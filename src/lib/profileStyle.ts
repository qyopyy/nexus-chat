/**
 * Profile styling: avatar decorations, colored/font/animated usernames,
 * and the server-sync merge for appearance. Pure helpers — rendering
 * lives in Avatar / NameTag, persistence in data.ts / AppearanceSync.
 */

export type NameEffect =
  | "none" | "shine" | "glow" | "rainbow" | "bounce"
  | "wave" | "neon" | "shimmer" | "aurora" | "sparkle" | "outline";
export type NameStyle = {
  color: string | null;
  /** Gradient preset id (NAME_GRADIENTS) or null — a gradient fill beats the solid color for the name text. */
  gradient: string | null;
  font: string;
  effect: NameEffect;
};

export const DEFAULT_NAME_STYLE: NameStyle = { color: null, gradient: null, font: "default", effect: "none" };

export const NAME_COLORS = [
  "#e63946", "#f4c542", "#2a9d5a", "#4cc9f0", "#ff8fab",
  "#5865f2", "#eb459e", "#faa61a", "#3ba55d", "#9b59b6",
  "#ffffff", "#ffd700",
  // 1.39.0 additions
  "#ff2040", "#3b6cff", "#a5f3fc", "#a78bfa",
  "#39ff14", "#ff7a18", "#f43f5e", "#00e5c7",
];

/** Two-stop gradient fills for usernames (stored as a preset id in name_style). */
export const NAME_GRADIENTS: { id: string; name: string; from: string; to: string }[] = [
  { id: "blood-moon", name: "Blood Moon", from: "#ff2040", to: "#7a0c1e" },
  { id: "royal-ice", name: "Royal Ice", from: "#3b6cff", to: "#a5f3fc" },
  { id: "sunset-drive", name: "Sunset Drive", from: "#ff7a18", to: "#f43f5e" },
  { id: "toxic-violet", name: "Toxic Violet", from: "#39ff14", to: "#7c3aed" },
  { id: "rose-gold", name: "Rose Gold", from: "#f43f5e", to: "#ffd700" },
  { id: "mint-circuit", name: "Mint Circuit", from: "#00e5c7", to: "#3b6cff" },
];

export function nameGradient(id: string | null | undefined): { from: string; to: string } | null {
  if (!id) return null;
  const g = NAME_GRADIENTS.find((x) => x.id === id);
  return g ? { from: g.from, to: g.to } : null;
}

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
  { id: "wave", name: "Wave" },
  { id: "neon", name: "Neon flicker" },
  { id: "shimmer", name: "Shimmer sweep" },
  { id: "aurora", name: "Aurora flow" },
  { id: "sparkle", name: "Sparkle" },
  { id: "outline", name: "Outline" },
];

/** Effects that paint their own gradient fill (a stored color/gradient must not override them). */
const SELF_FILL_EFFECTS: ReadonlySet<NameEffect> = new Set(["rainbow", "shine", "shimmer", "aurora", "sparkle"]);

const HEX = /^#[0-9a-f]{6}$/i;

export function normalizeNameStyle(raw: unknown): NameStyle {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_NAME_STYLE };
  const r = raw as Record<string, unknown>;
  return {
    color: typeof r.color === "string" && HEX.test(r.color) ? r.color.toLowerCase() : null,
    gradient: typeof r.gradient === "string" && nameGradient(r.gradient) ? r.gradient : null,
    font: typeof r.font === "string" && r.font in NAME_FONTS ? r.font : "default",
    effect: NAME_EFFECTS.some((e) => e.id === r.effect) ? (r.effect as NameEffect) : "none",
  };
}

export function isDefaultNameStyle(s: NameStyle): boolean {
  return !s.color && !s.gradient && s.font === "default" && s.effect === "none";
}

/** Per-letter split for the Wave effect (index drives the CSS animation delay). */
export function nameLetters(text: string): { ch: string; index: number }[] {
  return Array.from(text ?? "").map((ch, index) => ({ ch, index }));
}

/** Stagger between Wave letters, ms — mirrored by the CSS animation-delay calc. */
export const NAME_WAVE_STEP_MS = 90;

/** Inline style + effect class for a styled username. */
export function nameStyleProps(raw: unknown): { className: string; style: Record<string, string> } {
  const s = normalizeNameStyle(raw);
  const style: Record<string, string> = {};
  const stack = NAME_FONTS[s.font]?.stack;
  if (stack) style.fontFamily = stack;
  if (s.font === "pixel") style.letterSpacing = "0.04em";
  const grad = nameGradient(s.gradient);
  // --name-color drives the glow/neon shadow colour: gradient start wins, else the solid colour.
  const glowColor = grad?.from ?? s.color;
  if (glowColor) style["--name-color"] = glowColor;
  if (s.effect === "outline") {
    // Outline paints only the glyph stroke in the chosen colour; the
    // fill stays transparent, so the generic colour/gradient fill below
    // must not run. --name-color (set above) carries the colour.
    style.color = "transparent";
  } else if (!SELF_FILL_EFFECTS.has(s.effect)) {
    if (grad) {
      // Gradient text fill: transparent glyphs over a clipped two-stop gradient.
      style.backgroundImage = `linear-gradient(90deg, ${grad.from}, ${grad.to})`;
      style.backgroundClip = "text";
      style.WebkitBackgroundClip = "text";
      style.color = "transparent";
    } else if (s.color) {
      style.color = s.color;
    }
  } else if (s.effect === "shimmer" && glowColor) {
    // Shimmer sweeps a white band across the chosen colour/gradient.
    style["--name-color"] = glowColor;
  }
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
