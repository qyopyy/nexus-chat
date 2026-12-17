/** Cartoon face pins for Wump. Drawn here — not Snapchat Bitmoji art. */

export type WumpMood = "smile" | "cool" | "wink";

export type WumpMoji = {
  skin: string;
  hair: string;
  mood: WumpMood;
};

export const MOJI_SKINS = ["#ffd7c2", "#f1c27d", "#e0ac69", "#c68642", "#8d5524"];
export const MOJI_HAIRS = ["#1a1a1a", "#fcee0a", "#ff2bd6", "#7af6ff", "#6b3f1d"];
const MOODS: WumpMood[] = ["smile", "cool", "wink"];
const KEY = "wump.moji.v1";

function pick<T>(list: T[], n: number) {
  return list[Math.abs(n) % list.length]!;
}

function hash(id: string) {
  let n = 0;
  for (let i = 0; i < id.length; i++) n = (n * 33 + id.charCodeAt(i)) >>> 0;
  return n;
}

export function mojiFromId(id: string): WumpMoji {
  const n = hash(id || "wump");
  return {
    skin: pick(MOJI_SKINS, n),
    hair: pick(MOJI_HAIRS, n >>> 3),
    mood: pick(MOODS, n >>> 6),
  };
}

export function loadMyMoji(id: string): WumpMoji {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null") as Partial<WumpMoji> | null;
    if (raw && MOJI_SKINS.includes(String(raw.skin)) && MOJI_HAIRS.includes(String(raw.hair)) && MOODS.includes(raw.mood as WumpMood)) {
      return { skin: raw.skin!, hair: raw.hair!, mood: raw.mood as WumpMood };
    }
  } catch {
    /* private mode */
  }
  return mojiFromId(id);
}

export function saveMyMoji(moji: WumpMoji) {
  try {
    localStorage.setItem(KEY, JSON.stringify(moji));
  } catch {
    /* private mode */
  }
}

/** Inline SVG. Colors come only from the fixed palettes. */
export function mojiSvg(moji: WumpMoji) {
  const skin = MOJI_SKINS.includes(moji.skin) ? moji.skin : MOJI_SKINS[0];
  const hair = MOJI_HAIRS.includes(moji.hair) ? moji.hair : MOJI_HAIRS[0];
  const mouth =
    moji.mood === "cool"
      ? `<rect x="24" y="40" width="16" height="3" rx="1.5" fill="#3a2418"/>`
      : `<path d="M22 38c4 6 16 6 20 0" fill="none" stroke="#3a2418" stroke-width="2.4" stroke-linecap="round"/>`;
  const eyes =
    moji.mood === "wink"
      ? `<circle cx="24" cy="32" r="2.4" fill="#1a120c"/><path d="M36 32h8" stroke="#1a120c" stroke-width="2.2" stroke-linecap="round"/>`
      : moji.mood === "cool"
        ? `<rect x="18" y="30" width="10" height="3" rx="1.5" fill="#1a120c"/><rect x="36" y="30" width="10" height="3" rx="1.5" fill="#1a120c"/>`
        : `<circle cx="24" cy="32" r="2.4" fill="#1a120c"/><circle cx="40" cy="32" r="2.4" fill="#1a120c"/>`;
  return `<svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true"><circle cx="32" cy="34" r="18" fill="${skin}"/><path d="M16 30c2-14 30-16 34-2 2 4-2 6-4 2-4-10-24-10-28 0-2 4-6 2-2 0z" fill="${hair}"/>${eyes}${mouth}</svg>`;
}
