// Nexus Map look: the app's own Nexus themes (the ones from Appearance) plus a dark-blue "Nexus Navy" default.
// Everything becomes CSS variables on the map root, so the sheets, buttons and the tinted map tiles follow one choice.
import { THEMES, type ThemeColors } from "./theme";

export type MapTheme = { id: string; name: string; colors: ThemeColors; dark: boolean };

const NAVY: ThemeColors = {
  rail: "#050d1f",
  side: "#0b1b3a",
  chat: "#0a1530",
  panel: "#081329",
  hover: "#152a52",
  active: "#1d3a6e",
  input: "#12254a",
  line: "#1e3563",
  txt: "#eaf1ff",
  sub: "#9db4dd",
  faint: "#6c85b5",
  accent: "#3b82f6",
  accent2: "#2563eb",
  bubbleMe: "#1d4ed8",
  bubble: "#12254a",
  menu: "#050d1f",
  wall: "#0a1530",
};

export const DEFAULT_MAP_THEME = "navy";

function hex(c: string): [number, number, number] {
  const n = parseInt(c.replace("#", "").slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
/** Relative brightness 0..1 of a #rrggbb colour. */
export function luminance(c: string): number {
  const [r, g, b] = hex(c);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}
/** Hue 0..360 of a #rrggbb colour (0 for greys). */
export function hueOf(c: string): number {
  const [r, g, b] = hex(c).map((v) => v / 255);
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const d = mx - mn;
  if (d < 0.02) return 0;
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  return (h + 360) % 360;
}
export function rgba(c: string, a: number): string {
  const [r, g, b] = hex(c);
  return `rgba(${r},${g},${b},${a})`;
}

export function allMapThemes(): MapTheme[] {
  const list: MapTheme[] = [{ id: "navy", name: "Nexus Navy", colors: NAVY, dark: true }];
  for (const [id, t] of Object.entries(THEMES)) list.push({ id, name: t.name, colors: t.colors, dark: luminance(t.colors.chat) < 0.45 });
  return list;
}
export function mapThemeById(id: string | null | undefined): MapTheme {
  const all = allMapThemes();
  return all.find((t) => t.id === id) ?? all[0];
}

/** CSS variables for the map root. */
export function themeVars(t: MapTheme): Record<string, string> {
  const c = t.colors;
  return {
    "--m-sheet": rgba(c.side, t.dark ? 0.86 : 0.9),
    "--m-card": rgba(c.hover, t.dark ? 0.72 : 0.85),
    "--m-ctrl": rgba(c.side, t.dark ? 0.9 : 0.94),
    "--m-field": rgba(c.input, 0.85),
    "--m-txt": c.txt,
    "--m-sub": c.sub,
    "--m-faint": c.faint,
    "--m-line": rgba(c.line, 0.9),
    "--m-accent": c.accent,
    "--m-accent2": c.accent2,
    "--m-on-accent": luminance(c.accent) > 0.62 ? "#06101f" : "#ffffff",
    "--m-route": t.dark ? "#4c9bff" : "#2f6fe8",
    "--m-route-casing": t.dark ? "#06142e" : "#ffffff",
  };
}

/**
 * Dark themes tint the dark map tiles toward the theme's colour (a navy map for Nexus Navy).
 * `tiles: "light"` means the basemap is the light OpenStreetMap style, which is inverted before the same tint.
 */
export function tileFilter(t: MapTheme, style: string, tiles: "light" | "dark" = "dark"): string {
  if (!t.dark || style !== "dark") return "none";
  const rot = Math.round(hueOf(t.colors.accent) - 38);
  const tint = `brightness(1.55) sepia(1) hue-rotate(${rot - 5}deg) saturate(2.8)`;
  return tiles === "light" ? `invert(1) hue-rotate(180deg) ${tint}` : tint;
}
/** The tile style that goes with a theme until the person picks one. */
export function autoStyle(t: MapTheme): "streets" | "dark" {
  return t.dark ? "dark" : "streets";
}
