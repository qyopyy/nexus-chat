// Look of Nexus KRÉTA: ready-made themes (Ksubi 99 is the default) and your own.
export type KFont = "grunge" | "sans" | "mono" | "serif";
export type KTexture = "denim" | "grain" | "grid" | "glow" | "none";
export type KTheme = {
  id: string;
  name: string;
  light: boolean;
  bg: string;
  surface: string;
  surface2: string;
  text: string;
  sub: string;
  line: string;
  accent: string;
  accent2: string;
  good: string;
  warn: string;
  bad: string;
  radius: number;
  font: KFont;
  texture: KTexture;
  /** big faint word behind the header */
  mark: string;
};

export const KSUBI99: KTheme = {
  id: "ksubi99",
  name: "Ksubi 99",
  light: false,
  bg: "#0b0b0c",
  surface: "#161617",
  surface2: "#202022",
  text: "#ece8df",
  sub: "#8f8c85",
  line: "#2c2c2f",
  accent: "#d4ff2a",
  accent2: "#ff4d3d",
  good: "#9be564",
  warn: "#ffc83d",
  bad: "#ff4d3d",
  radius: 6,
  font: "grunge",
  texture: "denim",
  mark: "99",
};
/** Black with a red glow: the default look. */
export const NOIR: KTheme = {
  id: "noir",
  name: "Nexus Noir",
  light: false,
  bg: "#050506",
  surface: "#111113",
  surface2: "#1a1a1d",
  text: "#f4f4f5",
  sub: "#9b9ba3",
  line: "#27272b",
  accent: "#e5202f",
  accent2: "#ff6a5c",
  good: "#3ddc84",
  warn: "#ffb020",
  bad: "#ff4d5e",
  radius: 14,
  font: "sans",
  texture: "glow",
  mark: "",
};
const mk = (id: string, name: string, o: Partial<KTheme>): KTheme => ({ ...KSUBI99, id, name, mark: "", texture: "none", font: "sans", radius: 16, ...o });
export const THEMES: KTheme[] = [
  NOIR,
  KSUBI99,
  mk("midnight", "Midnight", { bg: "#0b1020", surface: "#141b33", surface2: "#1d2745", text: "#e8ecff", sub: "#8b95c2", line: "#27325a", accent: "#7c8cff", accent2: "#c084fc", good: "#4ade80", warn: "#fbbf24", bad: "#f87171", texture: "grain" }),
  mk("paper", "Paper", { light: true, bg: "#f6f3ec", surface: "#ffffff", surface2: "#efe9dc", text: "#1c1b18", sub: "#6f6a5e", line: "#e1d9c8", accent: "#1f6feb", accent2: "#d9480f", good: "#2f9e44", warn: "#e67700", bad: "#e03131", font: "serif" }),
  mk("sakura", "Sakura", { light: true, bg: "#fff1f5", surface: "#ffffff", surface2: "#ffe0ea", text: "#3b1020", sub: "#9a5b72", line: "#ffc9da", accent: "#e8457c", accent2: "#a855f7", good: "#16a34a", warn: "#d97706", bad: "#dc2626", radius: 22 }),
  mk("terminal", "Terminal", { bg: "#020a05", surface: "#07140b", surface2: "#0c2114", text: "#b8ffcb", sub: "#4f9a68", line: "#14402a", accent: "#3dff7a", accent2: "#00d4ff", good: "#3dff7a", warn: "#ffe14d", bad: "#ff5c5c", font: "mono", radius: 4, texture: "grid" }),
  mk("ocean", "Ocean", { bg: "#04202b", surface: "#0a3042", surface2: "#0f4259", text: "#e3f6ff", sub: "#7fb7cf", line: "#14566f", accent: "#2dd4ff", accent2: "#34d399", good: "#34d399", warn: "#fcd34d", bad: "#fb7185" }),
  mk("sunset", "Sunset", { bg: "#1a0b14", surface: "#2a1220", surface2: "#3a1a2c", text: "#ffeede", sub: "#c79a8a", line: "#522339", accent: "#ff7a45", accent2: "#ff3d8b", good: "#8be28b", warn: "#ffd166", bad: "#ff5d73", texture: "grain" }),
];
export const DEFAULT_THEME_ID = "noir";
export const FONT_STACK: Record<KFont, { head: string; body: string }> = {
  grunge: { head: "Impact, Haettenschweiler, 'Arial Narrow Bold', 'Helvetica Neue', sans-serif", body: "'Helvetica Neue', Arial, system-ui, sans-serif" },
  sans: { head: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif", body: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" },
  mono: { head: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace", body: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace" },
  serif: { head: "Georgia, 'Times New Roman', serif", body: "Georgia, 'Times New Roman', serif" },
};

const HEX = /^#[0-9a-f]{6}$/i;
export const isHex = (v: unknown): v is string => typeof v === "string" && HEX.test(v);
const hexOr = (v: unknown, d: string) => (isHex(v) ? v.toLowerCase() : d);
const oneOf = <T extends string>(v: unknown, all: readonly T[], d: T): T => (typeof v === "string" && (all as readonly string[]).includes(v) ? (v as T) : d);

/** A custom theme from anything stored or typed: bad parts fall back to Nexus Noir. */
export function cleanTheme(raw: unknown, base: KTheme = NOIR): KTheme {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const radius = typeof r.radius === "number" && Number.isFinite(r.radius) ? Math.max(0, Math.min(28, Math.round(r.radius))) : base.radius;
  const name = typeof r.name === "string" ? r.name.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 24) : "";
  const mark = typeof r.mark === "string" ? r.mark.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 4) : base.mark;
  return {
    id: "custom",
    name: name || "My theme",
    light: typeof r.light === "boolean" ? r.light : luminance(hexOr(r.bg, base.bg)) > 0.5,
    bg: hexOr(r.bg, base.bg),
    surface: hexOr(r.surface, base.surface),
    surface2: hexOr(r.surface2, base.surface2),
    text: hexOr(r.text, base.text),
    sub: hexOr(r.sub, base.sub),
    line: hexOr(r.line, base.line),
    accent: hexOr(r.accent, base.accent),
    accent2: hexOr(r.accent2, base.accent2),
    good: hexOr(r.good, base.good),
    warn: hexOr(r.warn, base.warn),
    bad: hexOr(r.bad, base.bad),
    radius,
    font: oneOf(r.font, ["grunge", "sans", "mono", "serif"] as const, base.font),
    texture: oneOf(r.texture, ["denim", "grain", "grid", "glow", "none"] as const, base.texture),
    mark,
  };
}

const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
export function luminance(hex: string): number {
  if (!isHex(hex)) return 0;
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * lin(((n >> 16) & 255) / 255) + 0.7152 * lin(((n >> 8) & 255) / 255) + 0.0722 * lin((n & 255) / 255);
}
export function contrast(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** Black or white, whichever reads better on `bg` (for text on accent-coloured buttons). */
export const onColor = (bg: string): string => (contrast(bg, "#000000") >= contrast(bg, "#ffffff") ? "#000000" : "#ffffff");

export function themeById(id: string | null | undefined, custom?: KTheme | null): KTheme {
  if (id === "custom" && custom) return custom;
  return THEMES.find((t) => t.id === id) ?? NOIR;
}

const NOISE = "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .55 0'/></filter><rect width='100%' height='100%' filter='url(%23n)' opacity='.5'/></svg>\")";
/** CSS custom properties and the background texture for a theme. */
export function themeVars(t: KTheme): Record<string, string> {
  const fonts = FONT_STACK[t.font];
  const tex =
    t.texture === "denim"
      ? `radial-gradient(120% 60% at 15% 0%, rgba(255,255,255,.07), transparent 60%), radial-gradient(90% 50% at 90% 35%, rgba(255,255,255,.05), transparent 65%), repeating-linear-gradient(115deg, rgba(255,255,255,.028) 0 1px, transparent 1px 4px), ${NOISE}`
      : t.texture === "grain"
        ? NOISE
        : t.texture === "glow"
          ? `radial-gradient(90% 55% at 100% -8%, color-mix(in srgb, ${t.accent} 30%, transparent), transparent 62%), radial-gradient(70% 45% at -10% 105%, color-mix(in srgb, ${t.accent} 14%, transparent), transparent 62%)`
          : t.texture === "grid"
          ? `linear-gradient(${t.line} 1px, transparent 1px), linear-gradient(90deg, ${t.line} 1px, transparent 1px)`
          : "none";
  return {
    "--k-bg": t.bg,
    "--k-surface": t.surface,
    "--k-surface2": t.surface2,
    "--k-text": t.text,
    "--k-sub": t.sub,
    "--k-line": t.line,
    "--k-accent": t.accent,
    "--k-accent2": t.accent2,
    "--k-on-accent": onColor(t.accent),
    "--k-good": t.good,
    "--k-warn": t.warn,
    "--k-bad": t.bad,
    "--k-radius": `${t.radius}px`,
    "--k-head": fonts.head,
    "--k-body": fonts.body,
    "--k-tex": tex,
    "--k-tex-size": t.texture === "grid" ? "28px 28px" : t.texture === "denim" ? "auto, auto, auto, 160px 160px" : t.texture === "grain" ? "160px 160px" : "auto",
    "--k-head-case": t.font === "grunge" ? "uppercase" : "none",
    "--k-head-track": t.font === "grunge" ? ".05em" : "0",
  };
}
export const gradeColor = (v: number | null, t: KTheme): string => (v == null ? t.sub : v >= 4.5 ? t.good : v >= 3.5 ? t.accent : v >= 2.5 ? t.warn : t.bad);
