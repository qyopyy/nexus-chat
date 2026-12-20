/**
 * Profile styling: avatar decorations, colored/font/animated usernames,
 * and the server-sync merge for appearance. Pure helpers — rendering
 * lives in Avatar / NameTag, persistence in data.ts / AppearanceSync.
 */

export type NameEffect = "none" | "shine" | "glow" | "rainbow" | "bounce";
export type NameStyle = {
  color: string | null;
  font: string;
  effect: NameEffect;
};

export const DEFAULT_NAME_STYLE: NameStyle = { color: null, font: "default", effect: "none" };

export const NAME_COLORS = [
  "#e63946", "#f4c542", "#2a9d5a", "#4cc9f0", "#ff8fab",
  "#5865f2", "#eb459e", "#faa61a", "#3ba55d", "#9b59b6",
  "#ffffff", "#ffd700",
];

/** System stacks only — no extra font downloads for other people's names. */
export const NAME_FONTS: Record<string, { name: string; stack: string | null }> = {
  default: { name: "Default", stack: null },
  rounded: { name: "Rounded", stack: 'ui-rounded, "SF Pro Rounded", system-ui, sans-serif' },
  serif: { name: "Serif", stack: 'Georgia, "Times New Roman", serif' },
  display: { name: "Display", stack: '"Arial Black", Impact, system-ui, sans-serif' },
  mono: { name: "Mono", stack: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace' },
  hand: { name: "Handwriting", stack: '"Segoe Script", "Comic Sans MS", cursive' },
  pixel: { name: "Pixel", stack: '"Courier New", ui-monospace, monospace' },
};

export const NAME_EFFECTS: { id: NameEffect; name: string }[] = [
  { id: "none", name: "None" },
  { id: "shine", name: "Gradient shine" },
  { id: "glow", name: "Glow pulse" },
  { id: "rainbow", name: "Rainbow" },
  { id: "bounce", name: "Bounce" },
];

const HEX = /^#[0-9a-f]{6}$/i;

export function normalizeNameStyle(raw: unknown): NameStyle {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_NAME_STYLE };
  const r = raw as Record<string, unknown>;
  return {
    color: typeof r.color === "string" && HEX.test(r.color) ? r.color.toLowerCase() : null,
    font: typeof r.font === "string" && r.font in NAME_FONTS ? r.font : "default",
    effect: NAME_EFFECTS.some((e) => e.id === r.effect) ? (r.effect as NameEffect) : "none",
  };
}

export function isDefaultNameStyle(s: NameStyle): boolean {
  return !s.color && s.font === "default" && s.effect === "none";
}

/** Inline style + effect class for a styled username. */
export function nameStyleProps(raw: unknown): { className: string; style: Record<string, string> } {
  const s = normalizeNameStyle(raw);
  const style: Record<string, string> = {};
  const stack = NAME_FONTS[s.font]?.stack;
  if (stack) style.fontFamily = stack;
  if (s.font === "pixel") style.letterSpacing = "0.04em";
  if (s.color && s.effect !== "rainbow" && s.effect !== "shine") style.color = s.color;
  if (s.color) style["--name-color"] = s.color;
  const className = s.effect === "none" ? "" : `namefx namefx-${s.effect}`;
  return { className, style };
}

/** Christmas + extra avatar decorations (ids stored in avatar_decoration). */
export const EXTRA_DECORATIONS: { id: string; name: string }[] = [
  { id: "wreath", name: "🎄 Wreath" },
  { id: "santa", name: "🎅 Santa hat" },
  { id: "snowglobe", name: "🔮 Snow globe" },
  { id: "lights", name: "💡 Lights" },
  { id: "candy", name: "🍬 Candy cane" },
  { id: "aurora", name: "🌌 Aurora" },
  { id: "star", name: "⭐ Starlight" },
];

const KNOWN_DECORATIONS = new Set([
  "", "rainbow", "fire", "neon", "galaxy", "gold", "ice", "toxic", "love",
  ...EXTRA_DECORATIONS.map((d) => d.id),
]);

export function validDecoration(id: string | null | undefined): string | null {
  return id && KNOWN_DECORATIONS.has(id) ? id : null;
}

/**
 * Server appearance sync merge. The server copy wins when it carries an
 * explicit theme choice; a local explicit choice beats a server copy
 * that never made one (e.g. first sync from a new device). Returns the
 * appearance to show, or null to keep local as-is.
 */
export function mergeServerAppearance<T extends { themeChoiceSeason?: string | null }>(
  local: T,
  server: Partial<T> | null | undefined,
  season: string,
): Partial<T> | null {
  if (!server || typeof server !== "object" || !Object.keys(server).length) return null;
  const serverChose = server.themeChoiceSeason === season;
  const localChose = local.themeChoiceSeason === season;
  if (serverChose || !localChose) return server;
  return null;
}

/** Fields safe to persist server-side (no huge data-URL wallpapers). */
export function appearanceForServer<T extends Record<string, unknown>>(a: T): Partial<T> {
  const out: Record<string, unknown> = { ...a };
  for (const k of ["bgImage", "bgVideo"]) {
    const v = out[k];
    if (typeof v === "string" && v.length > 2048) out[k] = null;
  }
  if (typeof out.customCss === "string" && out.customCss.length > 20000) {
    out.customCss = out.customCss.slice(0, 20000);
  }
  return out as Partial<T>;
}
