/**
 * Profile badge icons (1.46.0) — a crisp inline-SVG badge set.
 *
 * Badges in the catalog still carry a legacy emoji `icon` string (data is
 * unchanged); this module maps a badge — by catalog `key` first, then by
 * its legacy emoji, then by name keywords — to one of the drawn SVG
 * kinds. Unknown/custom badges keep their emoji (kind "emoji").
 */

export type BadgeIconKind =
  | "founder"
  | "owner"
  | "admin"
  | "moderator"
  | "verified"
  | "premium"
  | "bot"
  | "og"
  | "beta"
  | "producer"
  | "christmas"
  | "artist"
  | "developer"
  | "partner"
  | "supporter"
  | "emoji";

export type BadgeLike = { key?: string | null; name?: string | null; icon?: string | null };

const KEY_KINDS: Record<string, BadgeIconKind> = {
  founder: "founder",
  owner: "owner",
  admin: "admin",
  staff: "admin",
  moderator: "moderator",
  mod: "moderator",
  verified: "verified",
  certified: "verified",
  premium: "premium",
  vip: "premium",
  booster: "premium",
  supporter: "supporter",
  partner: "partner",
  artist: "artist",
  producer: "producer",
  label: "producer",
  developer: "developer",
  og: "og",
  early: "og",
  legend: "og",
  high_profile: "og",
  beta: "beta",
  bughunter: "beta",
  christmas: "christmas",
  christmas_2026: "christmas",
  xmas: "christmas",
  bot: "bot",
};

const EMOJI_KINDS: Record<string, BadgeIconKind> = {
  "👑": "owner",
  "✦": "founder",
  "⭐": "founder",
  "🛡️": "admin",
  "🛡": "admin",
  "🔨": "moderator",
  "✓": "verified",
  "✔️": "verified",
  "✔": "verified",
  "💎": "premium",
  "🤖": "bot",
  "🔥": "og",
  "🧪": "beta",
  "🎄": "christmas",
  "🎅": "christmas",
  "🎧": "producer",
  "🎤": "artist",
  "💻": "developer",
  "🤝": "partner",
  "❤️": "supporter",
  "💖": "supporter",
};

const NAME_KINDS: [RegExp, BadgeIconKind][] = [
  [/founder/i, "founder"],
  [/owner/i, "owner"],
  [/moderator|\bmod\b/i, "moderator"],
  [/admin/i, "admin"],
  [/verified|certified/i, "verified"],
  [/premium|\bvip\b|booster/i, "premium"],
  [/\bbot\b/i, "bot"],
  [/christmas|xmas/i, "christmas"],
  [/producer|label/i, "producer"],
  [/artist/i, "artist"],
  [/developer|\bdev\b/i, "developer"],
  [/partner/i, "partner"],
  [/supporter/i, "supporter"],
  [/beta|bug ?hunter/i, "beta"],
  [/\bog\b|early|legend/i, "og"],
];

/** Role pseudo-badges are keyed `role-<role>` by NameTag. */
export function badgeIconKind(badge: BadgeLike): BadgeIconKind {
  const key = (badge.key ?? "").trim().toLowerCase().replace(/^role-/, "");
  if (key && KEY_KINDS[key]) return KEY_KINDS[key];
  const icon = (badge.icon ?? "").trim();
  if (icon && EMOJI_KINDS[icon]) return EMOJI_KINDS[icon];
  const name = badge.name ?? "";
  for (const [re, kind] of NAME_KINDS) if (re.test(name)) return kind;
  return "emoji";
}

/** Default brand colour per kind (used when a badge has no colour of its own). */
export const BADGE_KIND_COLORS: Record<Exclude<BadgeIconKind, "emoji">, string> = {
  founder: "#f0b232",
  owner: "#f0b232",
  admin: "#ed4245",
  moderator: "#3ba55d",
  verified: "#1d9bf0",
  premium: "#eb459e",
  bot: "#5865f2",
  og: "#ed7d31",
  beta: "#22d3ee",
  producer: "#a259ff",
  christmas: "#2ecc71",
  artist: "#ff7ab6",
  developer: "#57f7ff",
  partner: "#ffd166",
  supporter: "#ff5d73",
};
