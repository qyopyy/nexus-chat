/** Pure role-icon defs (v1.70.0) — no imports, unit-testable. */

/** Curated icon choices for roles (emoji, rendered as-is). */
export const ROLE_ICON_CHOICES = [
  "⭐", "🛡️", "👑", "🔥", "🎧", "🎤", "🎨", "🧠", "⚡", "🌙",
  "💎", "🚀", "🎮", "📸", "✍️", "🔧", "🌿", "🦊", "🐺", "❤️",
] as const;

export function isValidRoleIcon(v: unknown): v is string {
  return typeof v === "string" && v.length > 0 && v.length <= 8 && !/[\s<>{}]/.test(v);
}
