"use client";

import { BADGE_KIND_COLORS, badgeIconKind, type BadgeLike } from "@/lib/badgeIcons";

/**
 * Drawn SVG paths per badge kind (24×24 viewBox, single-colour fill
 * unless noted). Crisp at 16px where the old emoji glyphs blurred.
 */
const PATHS: Record<string, React.ReactNode> = {
  // crown (founder — with a small star cut above the centre point)
  founder: (
    <>
      <path d="M3 8.2 7.6 11 12 5.6 16.4 11 21 8.2 19.7 17.4a1.6 1.6 0 0 1-1.6 1.4H5.9a1.6 1.6 0 0 1-1.6-1.4L3 8.2Z" />
      <path d="M12 1.9l.8 1.7 1.7.8-1.7.8L12 6.9l-.8-1.7-1.7-.8 1.7-.8L12 1.9Z" />
    </>
  ),
  // crown, plainer band (owner)
  owner: <path d="M3 8.5 7.8 11.2 12 6l4.2 5.2L21 8.5l-1.2 8.2a1.8 1.8 0 0 1-1.8 1.5H6A1.8 1.8 0 0 1 4.2 16.7L3 8.5Zm2.6 11.2h12.8v1.6H5.6z" />,
  // shield with star (admin)
  admin: (
    <>
      <path d="M12 2.2 4.5 5v6.1c0 4.9 3.2 8.6 7.5 10.7 4.3-2.1 7.5-5.8 7.5-10.7V5L12 2.2Z" />
      <path fill="#fff" d="M12 7l1.5 3 3.3.5-2.4 2.3.6 3.3-3-1.6-3 1.6.6-3.3L7.2 10.5 10.5 10 12 7Z" />
    </>
  ),
  // shield with check (moderator)
  moderator: (
    <>
      <path d="M12 2.2 4.5 5v6.1c0 4.9 3.2 8.6 7.5 10.7 4.3-2.1 7.5-5.8 7.5-10.7V5L12 2.2Z" />
      <path fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" d="M8.4 11.8l2.5 2.5 4.7-5" />
    </>
  ),
  // seal with check (verified)
  verified: (
    <>
      <path d="M12 1.8l2.3 2 2.9-.4 1 2.8 2.6 1.4-1.2 2.7 1.2 2.7-2.6 1.4-1 2.8-2.9-.4-2.3 2-2.3-2-2.9.4-1-2.8L1.2 13 2.4 10.3 1.2 7.6l2.6-1.4 1-2.8 2.9.4z" transform="scale(0.92) translate(1 1)" />
      <path fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" d="M7.4 12.2l3 3 6-6.4" />
    </>
  ),
  // gem (premium)
  premium: <path d="M6.9 3.8h10.2L21.4 9 12 20.6 2.6 9l4.3-5.2ZM8.9 9l3.1 8.4L15.1 9H8.9Zm-4 0h2.6l2 5.4L4.9 9Zm14.2 0-4.6 5.4 2-5.4h2.6ZM12 5.4 10.2 7.6h3.6L12 5.4Z" />,
  // robot head (bot)
  bot: (
    <>
      <path d="M11 3.2V1.8a1 1 0 1 1 2 0v1.4c3.9.4 7 2.6 7 5.4v7.2a3.2 3.2 0 0 1-3.2 3.2H7.2A3.2 3.2 0 0 1 4 15.8V8.6c0-2.8 3.1-5 7-5.4Z" />
      <circle cx="9" cy="11" r="1.7" fill="#fff" />
      <circle cx="15" cy="11" r="1.7" fill="#fff" />
      <path fill="#fff" d="M8.6 15.4h6.8a1 1 0 1 1 0 2H8.6a1 1 0 1 1 0-2Z" />
      <path d="M2.6 9.4a1.6 1.6 0 0 1 1.6 1.6v2.6a1.6 1.6 0 1 1-3.2 0V11a1.6 1.6 0 0 1 1.6-1.6Zm18.8 0a1.6 1.6 0 0 1 1.6 1.6v2.6a1.6 1.6 0 1 1-3.2 0V11a1.6 1.6 0 0 1 1.6-1.6Z" />
    </>
  ),
  // flame (og)
  og: <path d="M12.6 1.6s.7 3-1.2 5.7C10 8.4 8.6 9.7 8.6 11.7a3.6 3.6 0 0 0 7.2 0c0-1-.4-1.8-.9-2.6-.3 1-1 1.7-1.9 2 .5-2.9-.4-7-2.4-9.5.8 1.2 1.4 2.7 2 4Zm-.6 20.6a7.9 7.9 0 0 1-7.9-7.9c0-3 1.7-5.2 3.2-7.2.4 1 1.1 1.9 2 2.4C9.6 8 10.2 6 10.2 4c3.4 1.9 5.4 5.6 5.5 8.7.9-.5 1.6-1.3 2.1-2.3 1.1 1.4 2.1 3.2 2.1 5 0 3.7-3.5 6.8-7.9 6.8Z" transform="scale(0.94) translate(0.7 0.7)" />,
  // flask (beta)
  beta: <path d="M10.2 2.4a1 1 0 0 1 1-1h1.6a1 1 0 1 1 0 2h-.3v4.1l4.9 9.3A2.4 2.4 0 0 1 15.3 20H8.7a2.4 2.4 0 0 1-2.1-3.2l4.9-9.3V3.4h-.3a1 1 0 0 1-1-1ZM8.3 15h7.4l-1.9-3.6H10.2L8.3 15Z" transform="translate(0 1)" />,
  // headphones + note (producer)
  producer: (
    <>
      <path d="M12 3a8 8 0 0 1 8 8v3.2a3 3 0 0 1-3 3h-.6a3 3 0 0 1-3-3v-2.4a3 3 0 0 1 3-3h.8A6.2 6.2 0 0 0 12 4.8 6.2 6.2 0 0 0 6.8 8.8h.8a3 3 0 0 1 3 3v2.4a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V11a8 8 0 0 1 8-8Z" />
      <path d="M17.8 17.6v2.6a2.8 2.8 0 0 1-2.8 2.8h-2.4a1.2 1.2 0 1 1 0-2.4h2.2v-3h3Z" />
    </>
  ),
  // tree (christmas 2026)
  christmas: (
    <>
      <path d="M12 1.6 6.4 8h2.7L4.6 13.4h5.2v2.4H7l5 4.6 5-4.6h-2.8v-2.4h5.2L14.9 8h2.7L12 1.6Zm-1 17.2h2v3.4h-2z" transform="scale(0.96) translate(0.5 0.4)" />
      <circle cx="12" cy="9.6" r="1" fill="#fff" />
      <circle cx="10" cy="13" r="0.9" fill="#fff" />
      <circle cx="14.2" cy="13.4" r="0.9" fill="#fff" />
    </>
  ),
  // mic (artist)
  artist: <path d="M12 2a3.5 3.5 0 0 1 3.5 3.5v5a3.5 3.5 0 1 1-7 0v-5A3.5 3.5 0 0 1 12 2ZM5.8 10.2a1 1 0 0 1 2 .3 4.2 4.2 0 0 0 7.8 0 1 1 0 0 1 2-.3 6.2 6.2 0 0 1-5.4 6V19h3.3a1 1 0 1 1 0 2H8.2a1 1 0 1 1 0-2h2.8v-2.8a6.2 6.2 0 0 1-5.2-6Z" />,
  // code brackets (developer)
  developer: <path d="M8.9 6.6a1.2 1.2 0 0 1 .3 1.7L6 12l3.2 3.7a1.2 1.2 0 1 1-1.8 1.6l-4-4.5a1.2 1.2 0 0 1 0-1.6l4-4.5a1.2 1.2 0 0 1 1.5-.1Zm6.2 0a1.2 1.2 0 0 1 1.5.1l4 4.5a1.2 1.2 0 0 1 0 1.6l-4 4.5a1.2 1.2 0 1 1-1.8-1.6L18 12l-3.2-3.7a1.2 1.2 0 0 1 .3-1.7ZM13.9 3.4a1.2 1.2 0 0 1 1 .6l-3.4 16.8a1.2 1.2 0 1 1-2.4-.5L12.5 3.5a1.2 1.2 0 0 1 1.4-.1Z" transform="scale(0.94) translate(0.7 0.7)" />,
  // handshake-ish link (partner)
  partner: <path d="M10.6 13.4a4.5 4.5 0 0 1 0-6.4l2.8-2.8a4.54 4.54 0 1 1 6.4 6.4l-1.4 1.4a1.13 1.13 0 1 1-1.6-1.6l1.4-1.4a2.28 2.28 0 1 0-3.2-3.2l-2.8 2.8a2.27 2.27 0 0 0 0 3.2 1.13 1.13 0 1 1-1.6 1.6Zm2.8-2.8a4.5 4.5 0 0 1 0 6.4l-2.8 2.8a4.54 4.54 0 1 1-6.4-6.4l1.4-1.4a1.13 1.13 0 1 1 1.6 1.6L5.8 15a2.28 2.28 0 1 0 3.2 3.2l2.8-2.8a2.27 2.27 0 0 0 0-3.2 1.13 1.13 0 1 1 1.6-1.6Z" />,
  // heart (supporter)
  supporter: <path d="M12 21s-7.5-4.9-9.8-9.2C.6 8.6 2.4 4.9 5.9 4.4c2-.3 3.9.7 5 2.2l1.1 1.5 1.1-1.5c1.1-1.5 3-2.5 5-2.2 3.5.5 5.3 4.2 3.7 7.4C19.5 16.1 12 21 12 21Z" transform="scale(0.94) translate(0.7 0.7)" />,
};

/**
 * The drawn badge icon for a catalog badge / role. Falls back to the
 * legacy emoji text when the badge is a custom one we don't know.
 */
export default function BadgeIcon({ badge, size = 13 }: { badge: BadgeLike & { color?: string | null }; size?: number }) {
  const kind = badgeIconKind(badge);
  if (kind === "emoji" || !PATHS[kind]) {
    return (
      <span aria-hidden style={{ fontSize: size, lineHeight: 1 }}>
        {badge.icon || "🏅"}
      </span>
    );
  }
  const color = badge.color && /^#[0-9a-f]{6}$/i.test(badge.color) ? badge.color : BADGE_KIND_COLORS[kind];
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden focusable="false" style={{ display: "block" }}>
      <g fill={color}>{PATHS[kind]}</g>
    </svg>
  );
}
