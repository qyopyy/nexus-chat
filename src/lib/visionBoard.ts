/**
 * 2027 Vision Board (slate 2026-12-23) — a board of goal cards: text,
 * an optional image, a category and a target date. This is vision
 * framing, deliberately NOT a resolution tracker: no streaks, no
 * scores, no guilt mechanics. Export as PNG (component) or text (here).
 * Device-local.
 */

export type VisionCategory = "Music" | "Career" | "Health" | "Money" | "Travel" | "Love & Family" | "Learning" | "Home" | "Other";

export const VISION_CATEGORIES: VisionCategory[] = ["Music", "Career", "Health", "Money", "Travel", "Love & Family", "Learning", "Home", "Other"];

export const CATEGORY_COLORS: Record<VisionCategory, string> = {
  Music: "#b388ff",
  Career: "#4fc3f7",
  Health: "#81c784",
  Money: "#ffd54f",
  Travel: "#4db6ac",
  "Love & Family": "#f48fb1",
  Learning: "#90caf9",
  Home: "#a1887f",
  Other: "#b0bec5",
};

export type VisionCard = {
  id: string;
  text: string;
  category: VisionCategory;
  /** yyyy-mm-dd or "" */
  targetDate: string;
  /** optional data URL image */
  image: string;
  createdAt: number;
};

let seq = 0;
export function visionId(): string {
  seq += 1;
  return `vb${Date.now().toString(36)}${seq.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function emptyCard(): VisionCard {
  return { id: visionId(), text: "", category: "Music", targetDate: "", image: "", createdAt: Date.now() };
}

/** Move a card one step (-1 up / +1 down); returns a new array, clamped. */
export function moveCard(cards: readonly VisionCard[], id: string, dir: -1 | 1): VisionCard[] {
  const idx = cards.findIndex((c) => c.id === id);
  if (idx < 0) return [...cards];
  const next = idx + dir;
  if (next < 0 || next >= cards.length) return [...cards];
  const out = [...cards];
  [out[idx], out[next]] = [out[next], out[idx]];
  return out;
}

/** Move a card to an absolute index (drag reorder), clamped. */
export function moveCardTo(cards: readonly VisionCard[], id: string, toIndex: number): VisionCard[] {
  const idx = cards.findIndex((c) => c.id === id);
  if (idx < 0) return [...cards];
  const out = [...cards];
  const [card] = out.splice(idx, 1);
  const clamped = Math.max(0, Math.min(out.length, toIndex));
  out.splice(clamped, 0, card);
  return out;
}

export function validateCard(c: VisionCard): string[] {
  const issues: string[] = [];
  if (!c.text.trim()) issues.push("Write the vision in one sentence");
  if (c.targetDate && !/^\d{4}-\d{2}-\d{2}$/.test(c.targetDate)) issues.push("Target date must be yyyy-mm-dd");
  return issues;
}

export function boardToText(cards: readonly VisionCard[], year = 2027): string {
  const lines = [`✨ MY ${year} VISION BOARD`, ""];
  const byCat = new Map<VisionCategory, VisionCard[]>();
  for (const c of cards) {
    const arr = byCat.get(c.category) ?? [];
    arr.push(c);
    byCat.set(c.category, arr);
  }
  for (const cat of VISION_CATEGORIES) {
    const arr = byCat.get(cat);
    if (!arr?.length) continue;
    lines.push(`${cat}:`);
    for (const c of arr) lines.push(`  • ${c.text.trim()}${c.targetDate ? ` — by ${c.targetDate}` : ""}`);
    lines.push("");
  }
  if (cards.length === 0) lines.push("(nothing pinned yet)");
  lines.push("No streaks, no scores — just the picture of where I'm headed.");
  return lines.join("\n");
}

const KEY = "nexus.visionBoard.v1";
export const BOARD_MAX = 40;

export function loadBoard(): VisionCard[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as VisionCard[];
    return Array.isArray(arr) ? arr.filter((c) => c && typeof c.id === "string").slice(0, BOARD_MAX) : [];
  } catch {
    return [];
  }
}

export function saveBoard(cards: VisionCard[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(cards.slice(0, BOARD_MAX)));
    return true;
  } catch {
    return false;
  }
}
