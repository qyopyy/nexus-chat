// 999 Studio — how the studio looks and moves (1.107.0): a theme, a style of
// motion and a speed, chosen in Look and motion and kept on this device.
//
// Pure: the lists, the cleaning of whatever was stored, the hue arithmetic
// that re-tones the painted sky for a theme, and which way a panel slides
// when you go from one tab to another. The stylesheet (daw.css) holds each
// theme's colours and each motion's keyframes; DawGalaxy.tsx puts the three
// choices on the studio's frame as data-look, data-motion and data-speed.

export type DawThemeId =
  | "galaxy" | "midnight" | "aurora" | "ember" | "orchid" | "graphite"
  // twenty more (1.107.0): the same ladder of brightness at other hues, generated with their accents checked for contrast
  | "ocean" | "lagoon" | "forest" | "moss" | "citrus" | "gold" | "amber" | "copper" | "crimson" | "rose" | "magenta" | "violet" | "indigo" | "cobalt" | "ice" | "steel" | "slate" | "mono" | "sunset" | "neon";
export type DawMotionId = "slide" | "rise" | "fade" | "zoom" | "spring" | "none";
export type DawSpeedId = "calm" | "normal" | "quick";

export interface DawLook {
  theme: DawThemeId;
  motion: DawMotionId;
  speed: DawSpeedId;
}

export interface DawTheme {
  id: DawThemeId;
  name: string;
  about: string;
  /** what the picker paints: the page, a surface on it, the accent, the text */
  swatch: { ink: string; rail: string; accent: string; bone: string };
  /** the sky: how far round the colour wheel the painted galaxy is turned (degrees), and how much colour it keeps (0..1) */
  sky: { turn: number; keep: number };
}

export const DAW_THEMES: readonly DawTheme[] = [
  { id: "galaxy", name: "Galaxy", about: "Deep violet space. The studio's own look.", swatch: { ink: "#07040f", rail: "#150c2c", accent: "#7c4dff", bone: "#f2edff" }, sky: { turn: 0, keep: 1 } },
  { id: "midnight", name: "Midnight", about: "Navy and electric blue, cool and calm.", swatch: { ink: "#05080e", rail: "#0e162a", accent: "#3d7dff", bone: "#eef3fe" }, sky: { turn: -40, keep: 0.95 } },
  { id: "aurora", name: "Aurora", about: "Northern lights: deep green sea, teal glow.", swatch: { ink: "#060d0c", rail: "#102824", accent: "#0e8f7e", bone: "#f0fcfa" }, sky: { turn: -92, keep: 0.85 } },
  { id: "ember", name: "Ember", about: "Warm charcoal lit by an orange fire.", swatch: { ink: "#0d0906", rail: "#261912", accent: "#d9541e", bone: "#fcf5f0" }, sky: { turn: 122, keep: 0.8 } },
  { id: "orchid", name: "Orchid", about: "Plum night with a magenta bloom.", swatch: { ink: "#0e050d", rail: "#281025", accent: "#c63fd0", bone: "#fdeffb" }, sky: { turn: 48, keep: 0.95 } },
  { id: "graphite", name: "Graphite", about: "Quiet greys. Nothing but the music has colour.", swatch: { ink: "#09090a", rail: "#1a1b1e", accent: "#6b7fa8", bone: "#f5f5f7" }, sky: { turn: -36, keep: 0.14 } },
  { id: "ocean", name: "Ocean", about: "Deep-sea blue with a bright current.", swatch: { ink: "#050a0e", rail: "#0e1e2a", accent: "#0a8ec7", bone: "#eef7fe" }, sky: { turn: -56, keep: 0.89 } },
  { id: "lagoon", name: "Lagoon", about: "Teal water, turquoise light.", swatch: { ink: "#060d0d", rail: "#112527", accent: "#11978e", bone: "#f0fbfc" }, sky: { turn: -75, keep: 0.74 } },
  { id: "forest", name: "Forest", about: "Pine dark with leaf green.", swatch: { ink: "#060d09", rail: "#122619", accent: "#259d49", bone: "#f1fbf5" }, sky: { turn: -119, keep: 0.63 } },
  { id: "moss", name: "Moss", about: "Olive and lichen.", swatch: { ink: "#090c07", rail: "#1b2315", accent: "#64962c", bone: "#f5faf2" }, sky: { turn: -165, keep: 0.44 } },
  { id: "citrus", name: "Citrus", about: "Dark rind, lemon zest.", swatch: { ink: "#0c0c07", rail: "#222414", accent: "#9b8c08", bone: "#f9fbf2" }, sky: { turn: 167, keep: 0.53 } },
  { id: "gold", name: "Gold", about: "Old wood and gold leaf.", swatch: { ink: "#0d0b06", rail: "#262012", accent: "#aa800e", bone: "#fbf8f1" }, sky: { turn: 141, keep: 0.63 } },
  { id: "amber", name: "Amber", about: "Lamplight and resin.", swatch: { ink: "#0d0a06", rail: "#271d11", accent: "#c2720a", bone: "#fcf6f0" }, sky: { turn: 131, keep: 0.69 } },
  { id: "copper", name: "Copper", about: "Burnished copper on dark earth.", swatch: { ink: "#0d0806", rail: "#251813", accent: "#db5b24", bone: "#fbf4f1" }, sky: { turn: 115, keep: 0.58 } },
  { id: "crimson", name: "Crimson", about: "Black cherry with a red light.", swatch: { ink: "#0d0607", rail: "#261215", accent: "#e73c53", bone: "#fcf0f2" }, sky: { turn: 89, keep: 0.68 } },
  { id: "rose", name: "Rose", about: "Dusk pink with a soft rose light.", swatch: { ink: "#0d0609", rail: "#25131a", accent: "#e33b78", bone: "#fbf1f5" }, sky: { turn: 75, keep: 0.61 } },
  { id: "magenta", name: "Magenta", about: "Hot magenta on aubergine.", swatch: { ink: "#0e050a", rail: "#290f1f", accent: "#ed1d92", bone: "#fdeff7" }, sky: { turn: 63, keep: 0.84 } },
  { id: "violet", name: "Violet", about: "Deep violet, one step warmer than Galaxy.", swatch: { ink: "#0a050e", rail: "#1f0e2a", accent: "#a447eb", bone: "#f8eefe" }, sky: { turn: 15, keep: 0.89 } },
  { id: "indigo", name: "Indigo", about: "Ink blue with an indigo edge.", swatch: { ink: "#05050e", rail: "#0f0f29", accent: "#4f49e9", bone: "#efeffd" }, sky: { turn: -21, keep: 0.84 } },
  { id: "cobalt", name: "Cobalt", about: "Electric blue on blue-black.", swatch: { ink: "#04090f", rail: "#0d1b2b", accent: "#107df9", bone: "#edf5ff" }, sky: { turn: -49, keep: 1 } },
  { id: "ice", name: "Ice", about: "Cold grey-blue, pale glacier light.", swatch: { ink: "#080a0b", rail: "#171e21", accent: "#1b8fc0", bone: "#f3f7f9" }, sky: { turn: -61, keep: 0.36 } },
  { id: "steel", name: "Steel", about: "Brushed steel.", swatch: { ink: "#080a0b", rail: "#191c1f", accent: "#4e86b7", bone: "#f4f6f8" }, sky: { turn: -51, keep: 0.21 } },
  { id: "slate", name: "Slate", about: "Cool slate with lavender.", swatch: { ink: "#09090a", rail: "#1b1a1e", accent: "#7a66cc", bone: "#f5f5f7" }, sky: { turn: -9, keep: 0.13 } },
  { id: "mono", name: "Mono", about: "Black, white and nothing else.", swatch: { ink: "#09090a", rail: "#1c1c1c", accent: "#7d828c", bone: "#f6f6f6" }, sky: { turn: -41, keep: 0.02 } },
  { id: "sunset", name: "Sunset", about: "Plum dusk, orange horizon.", swatch: { ink: "#0b060d", rail: "#211226", accent: "#df590c", bone: "#f9f1fb" }, sky: { turn: 25, keep: 0.63 } },
  { id: "neon", name: "Neon", about: "Navy night with a pink sign.", swatch: { ink: "#05050e", rail: "#0e102a", accent: "#ff0090", bone: "#eeeffe" }, sky: { turn: -25, keep: 0.95 } },
];

export interface DawMotion {
  id: DawMotionId;
  name: string;
  about: string;
}

export const DAW_MOTIONS: readonly DawMotion[] = [
  { id: "slide", name: "Slide", about: "Tabs glide in from the side you are heading to; sheets slide up." },
  { id: "rise", name: "Rise", about: "Everything arrives from just below." },
  { id: "fade", name: "Fade", about: "A soft dissolve, nothing moves." },
  { id: "zoom", name: "Zoom", about: "Things grow into place from a little smaller." },
  { id: "spring", name: "Spring", about: "A slide that overshoots and settles, with a little bounce." },
  { id: "none", name: "Off", about: "No arrivals at all: every change is instant." },
];

export interface DawSpeed {
  id: DawSpeedId;
  name: string;
  /** every duration is multiplied by this */
  factor: number;
}

export const DAW_SPEEDS: readonly DawSpeed[] = [
  { id: "calm", name: "Calm", factor: 1.45 },
  { id: "normal", name: "Normal", factor: 1 },
  { id: "quick", name: "Quick", factor: 0.62 },
];

export const DEFAULT_LOOK: DawLook = { theme: "galaxy", motion: "slide", speed: "normal" };

/** Where the choice is kept (localStorage) and the event the studio's frame listens for when it changes. */
export const LOOK_KEY = "daw.look.v1";
export const LOOK_EVENT = "daw-look";

const has = <T extends { id: string }>(list: readonly T[], id: unknown): id is T["id"] => typeof id === "string" && list.some((x) => x.id === id);

/** Whatever was stored, as a look the studio can use: unknown or missing parts fall back to the defaults. */
export function cleanLook(raw: unknown): DawLook {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    theme: has(DAW_THEMES, r.theme) ? r.theme : DEFAULT_LOOK.theme,
    motion: has(DAW_MOTIONS, r.motion) ? r.motion : DEFAULT_LOOK.motion,
    speed: has(DAW_SPEEDS, r.speed) ? r.speed : DEFAULT_LOOK.speed,
  };
}

/** The stored text for a look, and back. Text that is not a look reads as the defaults. */
export function parseLook(text: string | null | undefined): DawLook {
  if (!text) return { ...DEFAULT_LOOK };
  try {
    return cleanLook(JSON.parse(text));
  } catch {
    return { ...DEFAULT_LOOK };
  }
}

export function themeOf(id: DawThemeId): DawTheme {
  return DAW_THEMES.find((t) => t.id === id) ?? DAW_THEMES[0];
}

export function speedFactor(id: DawSpeedId): number {
  return DAW_SPEEDS.find((s) => s.id === id)?.factor ?? 1;
}

/**
 * Which way a panel arrives when the open tab changes: "fwd" when the new
 * tab is to the right of the old one (its content comes in from the right),
 * "back" when it is to the left, "none" when there was no tab before, the
 * tab is the same, or either is not in the row.
 */
export function tabDirection(order: readonly string[], from: string | null | undefined, to: string): "fwd" | "back" | "none" {
  if (!from || from === to) return "none";
  const a = order.indexOf(from);
  const b = order.indexOf(to);
  if (a < 0 || b < 0) return "none";
  return b > a ? "fwd" : "back";
}

/** Where the sliding line under the open tab sits: inset from the tab's edges like the tab's own padding. */
export function tabInk(left: number, width: number, pad = 11): { x: number; w: number } {
  const w = Math.max(0, width - pad * 2);
  return { x: left + (width - w) / 2, w };
}

/** How far to scroll a row (scrollLeft) so the span [left, left + width] is in view with a margin; unchanged when it already is. */
export function scrollIntoRow(scrollLeft: number, viewWidth: number, left: number, width: number, margin = 24): number {
  if (viewWidth <= 0) return scrollLeft;
  if (left - margin < scrollLeft) return Math.max(0, left - margin);
  if (left + width + margin > scrollLeft + viewWidth) return Math.max(0, left + width + margin - viewWidth);
  return scrollLeft;
}

// ---------------------------------------------------------------------------
// Re-toning the sky. The galaxy is painted in violet (dawGalaxy.ts); a theme
// turns every colour of it round the wheel and keeps more or less of its
// colour. Done on the numbers before painting, in HSL, so brightness is kept
// exactly (a CSS hue-rotate filter is not a true turn of hue: it darkens
// blues and brightens yellows).

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (hp < 1) [r, g, b] = [c, x, 0];
  else if (hp < 2) [r, g, b] = [x, c, 0];
  else if (hp < 3) [r, g, b] = [0, c, x];
  else if (hp < 4) [r, g, b] = [0, x, c];
  else if (hp < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const m = l - c / 2;
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

/** One colour, turned and thinned for a sky. Same brightness in, same brightness out. */
export function toneRgb(r: number, g: number, b: number, sky: { turn: number; keep: number }): [number, number, number] {
  if (sky.turn === 0 && sky.keep === 1) return [r, g, b];
  const [h, s, l] = rgbToHsl(r, g, b);
  return hslToRgb(h + sky.turn, Math.max(0, Math.min(1, s * sky.keep)), l);
}

/** The same for the two ways the painter writes a colour: "r, g, b" and "#rrggbb". Anything else comes back untouched. */
export function toneColor(color: string, sky: { turn: number; keep: number }): string {
  if (sky.turn === 0 && sky.keep === 1) return color;
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (hex) {
    const [r, g, b] = toneRgb(parseInt(hex[1], 16), parseInt(hex[2], 16), parseInt(hex[3], 16), sky);
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  }
  const list = /^\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*$/.exec(color);
  if (list) return toneRgb(Number(list[1]), Number(list[2]), Number(list[3]), sky).join(", ");
  return color;
}
