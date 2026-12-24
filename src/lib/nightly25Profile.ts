/**
 * Pure logic for the v1.87.0 profile batch:
 *  9. Banner Gradient Editor — two picked colours + angle → a safe CSS
 *     gradient string for the existing `banner_color` profile field.
 * 10. Avatar Frame Shapes — circle / squircle / hexagon masks applied
 *     wherever the user's avatar renders (device pref, own display only).
 * 11. Profile Share Card — the lines + initials a canvas share card draws.
 */

const HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

export function isHexColor(value: string): boolean {
  return HEX_RE.test(value.trim());
}

export function normalizeHex(value: string, fallback = "#5865f2"): string {
  const v = value.trim().toLowerCase();
  if (!HEX_RE.test(v)) return fallback;
  if (v.length === 4) return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
  return v;
}

/** Clamp any angle input to 0–359 degrees. */
export function clampAngle(deg: number): number {
  if (!Number.isFinite(deg)) return 135;
  return ((Math.round(deg) % 360) + 360) % 360;
}

/**
 * Build the gradient string stored in banner_color. Only validated hex
 * colours and a clamped angle reach the string — nothing user-typed is
 * interpolated raw, so the value stays a plain CSS gradient.
 */
export function bannerGradient(from: string, to: string, angle: number): string {
  return `linear-gradient(${clampAngle(angle)}deg, ${normalizeHex(from)}, ${normalizeHex(to, "#1e1f22")})`;
}

/** Pull the two colours + angle back out of a stored gradient, for re-editing. */
export function parseBannerGradient(value: string | null | undefined): { from: string; to: string; angle: number } | null {
  if (!value) return null;
  const m = /^linear-gradient\((\d{1,3})deg,\s*(#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\)$/i.exec(value.trim());
  if (!m) return null;
  return { angle: clampAngle(Number(m[1])), from: m[2]!.toLowerCase(), to: m[3]!.toLowerCase() };
}

export const GRADIENT_PRESETS: { name: string; from: string; to: string; angle: number }[] = [
  { name: "Blurple dusk", from: "#5865f2", to: "#1e1f22", angle: 135 },
  { name: "Sunset drive", from: "#ff7a59", to: "#7c3aed", angle: 120 },
  { name: "Mint studio", from: "#34d399", to: "#0ea5e9", angle: 135 },
  { name: "Cherry cola", from: "#f43f5e", to: "#581c87", angle: 160 },
  { name: "Golden hour", from: "#fbbf24", to: "#ea580c", angle: 115 },
];

/* ── Avatar frame shapes ────────────────────────────────────────────── */

export type AvatarShape = "circle" | "squircle" | "hexagon";

export const AVATAR_SHAPES: { id: AvatarShape; label: string }[] = [
  { id: "circle", label: "Circle" },
  { id: "squircle", label: "Squircle" },
  { id: "hexagon", label: "Hexagon" },
];

export function isAvatarShape(value: unknown): value is AvatarShape {
  return value === "circle" || value === "squircle" || value === "hexagon";
}

/** Inline style for an avatar box in the given shape. Circle = today's look. */
export function avatarShapeStyle(shape: AvatarShape): { borderRadius: string; clipPath?: string } {
  if (shape === "squircle") return { borderRadius: "32%" };
  if (shape === "hexagon")
    return { borderRadius: "0px", clipPath: "polygon(25% 0%, 75% 0%, 100% 50%, 75% 100%, 25% 100%, 0% 50%)" };
  return { borderRadius: "9999px" };
}

/* ── Profile share card ─────────────────────────────────────────────── */

export type ShareCardData = {
  displayName: string;
  username: string;
  initials: string;
  lines: string[];
};

export function shareInitials(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

export function buildShareCard(input: {
  displayName: string;
  username: string;
  bio?: string | null;
  bannerColor?: string | null;
}): ShareCardData {
  const name = input.displayName.trim() || "Nexus member";
  const lines = [`@${input.username}`, "on Nexus Chat — nexusproject.cc"];
  const bio = (input.bio ?? "").replace(/\s+/g, " ").trim();
  if (bio) lines.splice(1, 0, bio.length > 90 ? `${bio.slice(0, 89)}…` : bio);
  return { displayName: name, username: input.username, initials: shareInitials(name), lines };
}
