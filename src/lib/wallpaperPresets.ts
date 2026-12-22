/** Chat wallpaper presets (1.42.0) — curated gradient scenes rendered to a
 *  PNG on-device (canvas) and uploaded through the normal wallpaper path,
 *  so a preset is shared with the chat exactly like a photo. Pure defs +
 *  draw plan here; the canvas work is a thin shell in ChatHeader. */

export type WallpaperPreset = {
  id: string;
  name: string;
  emoji: string;
  /** vertical gradient stops, top → bottom */
  stops: [string, string, string];
  /** decorative glow circles: [x%, y%, radius%, rgba colour] */
  glows: [number, number, number, string][];
  stars: boolean;
};

export const WALLPAPER_PRESETS: WallpaperPreset[] = [
  { id: "midnight", name: "Midnight", emoji: "🌌", stops: ["#0b1026", "#1b2a6b", "#0d9488"], glows: [[80, 12, 42, "rgba(124,58,237,0.35)"], [15, 78, 38, "rgba(13,148,136,0.30)"]], stars: true },
  { id: "sunset", name: "Sunset", emoji: "🌇", stops: ["#2b1055", "#7597de", "#ff4f9a"], glows: [[50, 68, 46, "rgba(255,179,71,0.45)"], [85, 15, 30, "rgba(255,79,154,0.30)"]], stars: false },
  { id: "forest", name: "Forest", emoji: "🌲", stops: ["#052e16", "#166534", "#0f766e"], glows: [[20, 20, 40, "rgba(74,222,128,0.28)"], [80, 85, 36, "rgba(13,148,136,0.30)"]], stars: false },
  { id: "ember", name: "Ember", emoji: "🔥", stops: ["#1c0a00", "#7c2d12", "#dc2626"], glows: [[50, 88, 48, "rgba(249,115,22,0.42)"], [12, 10, 26, "rgba(220,38,38,0.30)"]], stars: false },
  { id: "sakura", name: "Sakura", emoji: "🌸", stops: ["#2e1065", "#9d4edd", "#ffb7d5"], glows: [[78, 22, 40, "rgba(255,183,213,0.40)"], [18, 80, 34, "rgba(157,78,221,0.35)"]], stars: false },
  { id: "mono", name: "Mono", emoji: "🌑", stops: ["#050505", "#171717", "#262626"], glows: [[70, 30, 44, "rgba(255,255,255,0.10)"], [25, 75, 30, "rgba(255,255,255,0.07)"]], stars: true },
];

/** Deterministic pseudo-random star field for a preset (seeded by id). */
export function presetStars(id: string, count = 90): { x: number; y: number; r: number; a: number }[] {
  let s = 7;
  for (const ch of id) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  return Array.from({ length: count }, () => ({ x: rand(), y: rand(), r: 0.6 + rand() * 1.6, a: 0.25 + rand() * 0.6 }));
}

/** CSS background for the swatch preview — same stops as the rendered PNG. */
export function presetCss(p: WallpaperPreset): string {
  return `linear-gradient(180deg, ${p.stops[0]} 0%, ${p.stops[1]} 55%, ${p.stops[2]} 100%)`;
}
