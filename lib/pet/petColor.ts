// Small colour helpers for Nexus Pet. Everything returns #rrggbb so it is safe to put into SVG.
export type RGB = [number, number, number];
export const isHex = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
export const clamp255 = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
export function toRgb(hex: string): RGB {
  const n = parseInt(isHex(hex) ? hex.slice(1) : "888888", 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function toHex([r, g, b]: RGB): string {
  return `#${((1 << 24) | (clamp255(r) << 16) | (clamp255(g) << 8) | clamp255(b)).toString(16).slice(1)}`;
}
/** Mix two colours: t=0 → a, t=1 → b. */
export function mix(a: string, b: string, t: number): string {
  const x = toRgb(a);
  const y = toRgb(b);
  return toHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}
export const lighten = (hex: string, t: number) => mix(hex, "#ffffff", t);
export const darken = (hex: string, t: number) => mix(hex, "#000000", t);
/** Perceived brightness 0..255. */
export function luma(hex: string): number {
  const [r, g, b] = toRgb(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b;
}
