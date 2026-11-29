// Turning a photo into a pet's look: a small colour "scan" (centre-weighted k-means on the pixels), not 3D reconstruction.
// The result is a stylised cat or dog wearing the colours and a best-guess pattern of the real animal.
import { darken, isHex, lighten, luma, mix, toHex, toRgb, type RGB } from "./petColor";

export type Species = "cat" | "dog";
export type Pattern = "solid" | "tabby" | "spots" | "bicolor";
export type PetLook = { species: Species; fur: string; fur2: string; belly: string; ear: string; eye: string; nose: string; pattern: Pattern };

export const PATTERNS: Pattern[] = ["solid", "tabby", "spots", "bicolor"];

/** Cleans anything read from storage or a link into a valid look. */
export function cleanLook(raw: unknown): PetLook {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const species: Species = r.species === "dog" ? "dog" : "cat";
  const fur = isHex(r.fur) ? r.fur : "#d9a066";
  return {
    species,
    fur,
    fur2: isHex(r.fur2) ? r.fur2 : darken(fur, 0.3),
    belly: isHex(r.belly) ? r.belly : lighten(fur, 0.55),
    ear: isHex(r.ear) ? r.ear : "#f4a6b8",
    eye: isHex(r.eye) ? r.eye : "#6b4f1d",
    nose: isHex(r.nose) ? r.nose : species === "cat" ? "#f08aa0" : "#2b2321",
    pattern: PATTERNS.includes(r.pattern as Pattern) ? (r.pattern as Pattern) : "solid",
  };
}

type Px = { c: RGB; w: number };

/** Samples the picture: the middle of the frame counts most (that is where the pet usually is). */
export function samplePixels(data: ArrayLike<number>, w: number, h: number, step = 2): Px[] {
  const out: Px[] = [];
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const i = (y * w + x) * 4;
      if (data[i + 3] < 128) continue;
      const dx = (x / w - 0.5) * 2;
      const dy = (y / h - 0.5) * 2;
      const wt = Math.max(0.05, 1 - Math.min(1, Math.hypot(dx, dy * 0.9)));
      out.push({ c: [data[i], data[i + 1], data[i + 2]], w: wt * wt });
    }
  }
  return out;
}

const d2 = (a: RGB, b: RGB) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

/** Weighted k-means; deterministic (seeds are spread over the brightness range). */
export function cluster(px: Px[], k = 3, rounds = 8): { c: RGB; w: number }[] {
  if (px.length === 0) return [];
  const sorted = [...px].sort((a, b) => luma(toHex(a.c)) - luma(toHex(b.c)));
  let cents: RGB[] = Array.from({ length: k }, (_, i) => sorted[Math.min(sorted.length - 1, Math.floor(((i + 0.5) / k) * sorted.length))].c);
  let weights = new Array(k).fill(0);
  for (let r = 0; r < rounds; r++) {
    const sum = Array.from({ length: k }, () => [0, 0, 0, 0]);
    for (const p of px) {
      let best = 0;
      let bd = Infinity;
      for (let i = 0; i < k; i++) {
        const d = d2(p.c, cents[i]);
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      sum[best][0] += p.c[0] * p.w;
      sum[best][1] += p.c[1] * p.w;
      sum[best][2] += p.c[2] * p.w;
      sum[best][3] += p.w;
    }
    weights = sum.map((s) => s[3]);
    cents = sum.map((s, i) => (s[3] > 0 ? ([s[0] / s[3], s[1] / s[3], s[2] / s[3]] as RGB) : cents[i]));
  }
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  return cents.map((c, i) => ({ c, w: weights[i] / total })).sort((a, b) => b.w - a.w);
}

/** Pets are rarely neon; pull saturation back a little so the cartoon stays friendly, and keep it away from pure black/white. */
function tame(c: RGB): string {
  const l = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  const s = 0.88;
  const t: RGB = [l + (c[0] - l) * s, l + (c[1] - l) * s, l + (c[2] - l) * s];
  return toHex([Math.max(24, Math.min(240, t[0])), Math.max(24, Math.min(240, t[1])), Math.max(24, Math.min(240, t[2]))]);
}

/** Reads a photo's pixels (RGBA, row by row) and returns the pet's look. */
export function lookFromPixels(data: ArrayLike<number>, w: number, h: number, species: Species): PetLook {
  const groups = cluster(samplePixels(data, w, h), 3);
  if (groups.length === 0) return cleanLook({ species });
  // a background that is almost one flat colour would win; prefer the biggest group that is not extremely bright and flat
  const main = groups[0];
  const other = groups.find((g) => g !== main && Math.abs(luma(toHex(g.c)) - luma(toHex(main.c))) > 25) ?? groups[1] ?? main;
  const fur = tame(main.c);
  const fur2 = tame(other.c);
  const dl = Math.abs(luma(fur) - luma(fur2));
  const ratio = other.w / Math.max(0.01, main.w + other.w);
  let pattern: Pattern = "solid";
  if (dl > 60 && ratio > 0.22) pattern = "bicolor";
  else if (dl > 28 && ratio > 0.2) pattern = species === "cat" ? "tabby" : "spots";
  const dark = luma(fur) < 90;
  const eye = species === "cat" ? (dark ? "#f2c230" : luma(fur) > 170 ? "#5aa9e6" : "#7cb342") : dark ? "#8a5a2b" : "#5b3a1e";
  return cleanLook({
    species,
    fur,
    fur2: pattern === "solid" ? darken(fur, 0.22) : fur2,
    belly: pattern === "bicolor" && luma(fur2) > luma(fur) ? fur2 : lighten(fur, dark ? 0.35 : 0.55),
    ear: species === "cat" ? mix("#f4a6b8", fur, 0.25) : darken(fur, 0.25),
    eye,
    nose: species === "cat" ? mix("#f08aa0", fur, 0.2) : "#2b2321",
    pattern,
  });
}

export const PATTERN_LABEL: Record<Pattern, string> = { solid: "Solid coat", tabby: "Tabby stripes", spots: "Patches", bicolor: "Two-tone" };

/** A name for the main colour, for the scan readout. */
export function colourName(hex: string): string {
  const [r, g, b] = toRgb(hex);
  const l = luma(hex);
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  if (mx - mn < 22) return l < 55 ? "black" : l < 120 ? "grey" : l < 200 ? "silver" : "white";
  if (r >= g && r >= b) return g > r * 0.8 && l > 150 ? "cream" : g > r * 0.55 ? "ginger" : l < 110 ? "chocolate" : "red";
  if (g >= r && g >= b) return "olive";
  return "blue-grey";
}
