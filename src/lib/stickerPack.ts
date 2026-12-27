/**
 * Sticker Pack Maker (slate 2026-12-23; "Winter Sticker Pack Maker" until 1.107.0) — turn photos/drawings
 * into winter-framed stickers: each sticker exports as a PNG with a
 * thick white border (die-cut look) and optional caption text, plus a
 * pack manifest. Stickers can also be shared as a Nexus creation token
 * ([creation:…]) when the pack metadata fits the creation format — the
 * sticker IMAGES themselves are files you download; the token carries
 * only the pack name + sticker titles, and the UI says exactly that.
 */

export type StickerFrame = "snow" | "frost" | "pine" | "candy";

export type Sticker = {
  id: string;
  /** data URL of the source image */
  src: string;
  caption: string;
  frame: StickerFrame;
  w: number;
  h: number;
};

export type StickerPack = {
  id: string;
  name: string;
  stickers: Sticker[];
  updatedAt: number;
};

export const STICKER_FRAMES: { id: StickerFrame; name: string; ring: string; accent: string }[] = [
  { id: "snow", name: "Snow drift", ring: "#ffffff", accent: "#7cc4ff" },
  { id: "frost", name: "Frost", ring: "#dff3ff", accent: "#3d7ea6" },
  { id: "pine", name: "Pine", ring: "#e9f5ec", accent: "#1e5c3f" },
  { id: "candy", name: "Red stripe", ring: "#fff0f0", accent: "#d23b3b" },
];

export function frameById(id: StickerFrame) {
  return STICKER_FRAMES.find((f) => f.id === id) ?? STICKER_FRAMES[0];
}

let seq = 0;
export function stickerId(): string {
  seq += 1;
  return `st${Date.now().toString(36)}${seq.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function emptyPack(): StickerPack {
  return { id: stickerId(), name: "My Stickers", stickers: [], updatedAt: Date.now() };
}

/**
 * Output size for a sticker: fit inside maxDim, keep aspect, and add a
 * border pad (the die-cut white edge) around it.
 */
export function stickerOutputSize(w: number, h: number, maxDim = 512, padRatio = 0.06): { w: number; h: number; pad: number } {
  if (!(w > 0) || !(h > 0)) return { w: maxDim, h: maxDim, pad: Math.round(maxDim * padRatio) };
  const scale = Math.min(1, maxDim / Math.max(w, h));
  const iw = Math.round(w * scale);
  const ih = Math.round(h * scale);
  const pad = Math.max(8, Math.round(Math.max(iw, ih) * padRatio));
  return { w: iw + pad * 2, h: ih + pad * 2, pad };
}

export type PackManifest = {
  pack: string;
  count: number;
  stickers: { file: string; caption: string; frame: StickerFrame }[];
  note: string;
};

export function stickerFileName(pack: StickerPack, sticker: Sticker, index: number): string {
  const slug = (sticker.caption || `sticker-${index + 1}`)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${slug || `sticker-${index + 1}`}.png`;
}

export function packManifest(pack: StickerPack): PackManifest {
  return {
    pack: pack.name,
    count: pack.stickers.length,
    stickers: pack.stickers.map((s, i) => ({ file: stickerFileName(pack, s, i), caption: s.caption, frame: s.frame })),
    note: "Sticker PNGs have transparent corners outside the die-cut border. Made on-device with Nexus Sticker Pack Maker.",
  };
}

const KEY = "nexus.stickerPacks.v1";
export const PACK_MAX_STICKERS = 30;

export function loadPacks(): StickerPack[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as StickerPack[];
    return Array.isArray(arr) ? arr.filter((p) => p && typeof p.id === "string" && Array.isArray(p.stickers)) : [];
  } catch {
    return [];
  }
}

export function savePacks(packs: StickerPack[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(packs.slice(0, 10)));
    return true;
  } catch {
    return false;
  }
}
