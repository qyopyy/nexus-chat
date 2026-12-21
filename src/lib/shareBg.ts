/**
 * Nexus Drive share-page backgrounds — pure logic shared by the share
 * dialog (owner picks) and the public /s/<token> page (renders).
 *
 * A background is either a two-colour gradient (rendered as a CSS
 * linear-gradient built only from validated hex colours — never raw
 * user CSS) or an https image URL. Anything else is rejected, so a
 * stored background can never inject markup or script into the page.
 */

export type ShareBg = { type: "gradient"; from: string; to: string; angle?: number } | { type: "image"; url: string };

export const SHARE_BG_PRESETS: { id: string; label: string; bg: ShareBg }[] = [
  { id: "midnight", label: "Midnight", bg: { type: "gradient", from: "#2a1b4a", to: "#0b0b0f", angle: 160 } },
  { id: "sunset", label: "Sunset", bg: { type: "gradient", from: "#f97316", to: "#7c2d12", angle: 150 } },
  { id: "ocean", label: "Ocean", bg: { type: "gradient", from: "#0ea5e9", to: "#172554", angle: 165 } },
  { id: "forest", label: "Forest", bg: { type: "gradient", from: "#166534", to: "#052e16", angle: 160 } },
  { id: "candy", label: "Candy", bg: { type: "gradient", from: "#ec4899", to: "#4c1d95", angle: 140 } },
  { id: "gold", label: "Gold", bg: { type: "gradient", from: "#b45309", to: "#1c1917", angle: 155 } },
];

const HEX = /^#[0-9a-fA-F]{6}$/;

export const isHexColor = (s: unknown): s is string => typeof s === "string" && HEX.test(s);

/** Validate an owner-supplied image URL: https only, no credentials, sane length. */
export function isShareImageUrl(s: unknown): s is string {
  if (typeof s !== "string" || s.length < 12 || s.length > 500) return false;
  try {
    const u = new URL(s);
    return u.protocol === "https:" && !u.username && !u.password;
  } catch {
    return false;
  }
}

/** Parse + validate an unknown value into a ShareBg, or null when it isn't a safe background. */
export function parseShareBg(raw: unknown): ShareBg | null {
  if (!raw || typeof raw !== "object") return null;
  const b = raw as Record<string, unknown>;
  if (b.type === "gradient") {
    if (!isHexColor(b.from) || !isHexColor(b.to)) return null;
    const angle = typeof b.angle === "number" && Number.isFinite(b.angle) ? Math.round(((b.angle % 360) + 360) % 360) : 160;
    return { type: "gradient", from: b.from.toLowerCase(), to: b.to.toLowerCase(), angle };
  }
  if (b.type === "image") {
    if (!isShareImageUrl(b.url)) return null;
    return { type: "image", url: b.url };
  }
  return null;
}

/** CSS `background` value for the page body. Gradient colours are validated hex; image URLs are quoted + escaped. */
export function shareBgCss(bg: ShareBg): string {
  if (bg.type === "gradient") {
    const angle = bg.angle ?? 160;
    return `radial-gradient(1200px 600px at 50% -10%, ${bg.from}, transparent 60%), linear-gradient(${angle}deg, ${bg.from}, ${bg.to})`;
  }
  const url = bg.url.replace(/["\\]/g, "");
  return `linear-gradient(rgba(5,5,10,.72), rgba(5,5,10,.88)), url("${url}") center / cover no-repeat fixed, #0b0b0f`;
}
