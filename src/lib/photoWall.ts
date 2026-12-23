/**
 * Christmas Photo Wall (slate 2026-12-23) — a framed family photo wall
 * kept on this device (photos are stored as data URLs in localStorage,
 * so keep the wall small). Pure layout maths for the wall grid and the
 * one-PNG canvas export live here.
 */

export type WallFrame = "gold" | "pine" | "snow" | "berry";

export type WallPhoto = {
  id: string;
  /** data URL of the photo (device-local storage) */
  src: string;
  caption: string;
  frame: WallFrame;
  /** natural size, for layout */
  w: number;
  h: number;
};

export const FRAME_STYLES: { id: WallFrame; name: string; border: string; mat: string }[] = [
  { id: "gold", name: "Gold", border: "#c9a227", mat: "#fff8e7" },
  { id: "pine", name: "Pine green", border: "#1e5c3f", mat: "#f2f7f0" },
  { id: "snow", name: "Snow white", border: "#e8ecf1", mat: "#ffffff" },
  { id: "berry", name: "Berry red", border: "#a31621", mat: "#fdf1f0" },
];

export function frameStyle(id: WallFrame) {
  return FRAME_STYLES.find((f) => f.id === id) ?? FRAME_STYLES[0];
}

let seq = 0;
export function photoId(): string {
  seq += 1;
  return `pw${Date.now().toString(36)}${seq.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export type PlacedPhoto = { photo: WallPhoto; x: number; y: number; w: number; h: number };

/**
 * Lay photos out in a masonry-ish wall: fixed columns, each photo keeps
 * its aspect ratio, rows flow top-to-bottom in the shortest column.
 * Returns placements in canvas units plus the total wall height.
 */
export function layoutWall(photos: readonly WallPhoto[], wallWidth: number, columns: number, gap: number): { placed: PlacedPhoto[]; height: number } {
  const cols = Math.max(1, Math.floor(columns));
  const colW = (wallWidth - gap * (cols + 1)) / cols;
  const colHeights = new Array(cols).fill(gap) as number[];
  const placed: PlacedPhoto[] = [];
  for (const photo of photos) {
    const aspect = photo.w > 0 && photo.h > 0 ? photo.h / photo.w : 0.75;
    const h = Math.round(colW * Math.min(1.6, Math.max(0.4, aspect)));
    let col = 0;
    for (let c = 1; c < cols; c++) if (colHeights[c] < colHeights[col]) col = c;
    const x = gap + col * (colW + gap);
    const y = colHeights[col];
    placed.push({ photo, x, y, w: Math.round(colW), h });
    colHeights[col] = y + h + gap;
  }
  return { placed, height: Math.max(gap, ...colHeights) };
}

/** Columns that fit a wall width at a target photo width. */
export function columnsForWidth(wallWidth: number, targetPhotoWidth: number): number {
  return Math.max(1, Math.min(6, Math.floor(wallWidth / Math.max(80, targetPhotoWidth))));
}

const KEY = "nexus.photoWall.v1";
export const WALL_MAX_PHOTOS = 24;

export function loadWall(): WallPhoto[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as WallPhoto[];
    return Array.isArray(arr) ? arr.filter((p) => p && typeof p.id === "string" && typeof p.src === "string").slice(0, WALL_MAX_PHOTOS) : [];
  } catch {
    return [];
  }
}

export function saveWall(photos: WallPhoto[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(photos.slice(0, WALL_MAX_PHOTOS)));
    return true;
  } catch {
    return false; // storage full — caller should warn honestly
  }
}
