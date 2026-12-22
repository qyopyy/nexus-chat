"use client";

import { useMemo, useState } from "react";
import { activePlan } from "@/lib/premium";
import { useApp } from "@/store/app";
import { ROLE_INFO, type SiteRole } from "@/lib/theme";
import { cn } from "@/lib/utils";
import BadgeIcon from "./BadgeIcon";
import { isDefaultNameStyle, nameLetters, nameStyleProps, normalizeNameStyle } from "@/lib/profileStyle";
import { nicknameFor, useFriendNotes } from "@/lib/friendNotes";
import type { Badge } from "@/lib/types";

const EMPTY: string[] = [];

/** Per-letter spans for the Wave name effect (delay stagger via --i). */
export function FxLetters({ text }: { text: string }) {
  return (
    <>
      {nameLetters(text).map((l) => (
        <span key={l.index} className="namefx-letter" style={{ "--i": l.index } as React.CSSProperties}>
          {l.ch}
        </span>
      ))}
    </>
  );
}

/** Role badge + granted badges, sorted by priority */
export function Badges({ userId, size = "sm", max = 6, className }: { userId: string; size?: "sm" | "md" | "lg"; max?: number; className?: string }) {
  const role = useApp((s) => s.profiles[userId]?.site_role ?? "member") as SiteRole;
  const ids = useApp((s) => s.userBadges[userId] ?? EMPTY);
  const catalog = useApp((s) => s.badges);

  const list = useMemo(() => {
    const out: (Pick<Badge, "name" | "icon" | "color" | "description"> & { key: string; badgeKey: string | null })[] = [];
    if (role !== "member") {
      const r = ROLE_INFO[role] ?? ROLE_INFO.member;
      if (r.label) out.push({ key: `role-${role}`, badgeKey: `role-${role}`, name: r.label, icon: r.icon, color: r.color, description: r.text });
    }
    ids
      .map((id) => catalog[id])
      .filter((b) => b && b.key !== "verified" && b.key !== "premium")
      .sort((a, b) => b.priority - a.priority)
      .filter((b) => !out.some((o) => o.icon === b.icon))
      .forEach((b) => out.push({ key: b.id, badgeKey: b.key, name: b.name, icon: b.icon, color: b.color, description: b.description }));
    return out;
  }, [role, ids, catalog]);

  const verified = ids.some((id) => catalog[id]?.key === "verified");
  const shown = list.slice(0, verified ? Math.max(0, max - 1) : max);
  const [open, setOpen] = useState<string | null>(null);
  if (!shown.length && !verified) return null;
  const box = size === "lg" ? "h-7 min-w-7 text-base px-1.5" : size === "md" ? "h-5 min-w-5 text-[13px] px-1" : "h-4 min-w-4 text-[11px] px-0.5";
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-0.5 align-middle", className)}>
      {shown.map((b) => (
        <span key={b.key} className="relative inline-grid" onMouseEnter={() => setOpen(b.key)} onMouseLeave={() => setOpen(null)}>
          <button
            type="button"
            title={b.description ? `${b.name} — ${b.description}` : b.name}
            onClick={() => setOpen((v) => (v === b.key ? null : b.key))}
            className={cn("inline-grid place-items-center rounded-md leading-none", box)}
            style={{ background: `${b.color}26`, boxShadow: `inset 0 0 0 1px ${b.color}55` }}
            aria-expanded={open === b.key}
            aria-label={b.name}
          >
            <BadgeIcon badge={{ key: b.badgeKey, name: b.name, icon: b.icon, color: b.color }} size={size === "lg" ? 17 : size === "md" ? 14 : 12} />
          </button>
          {open === b.key && b.description && (
            <span role="tooltip" className="absolute top-full left-1/2 z-30 mt-1 w-48 -translate-x-1/2 rounded-xl bg-black px-3 py-2 text-left text-[11px] leading-snug font-normal text-white shadow-xl">
              {b.name}. {b.description}
            </span>
          )}
        </span>
      ))}
      {verified && <VerifiedCheck size={size === "lg" ? 22 : size === "md" ? 17 : 14} />}
    </span>
  );
}

/** Blue verified checkmark — always rendered after the name and every other badge */
export function VerifiedCheck({ size = 14, className }: { size?: number; className?: string }) {
  return (
    <span title="Verified" className={cn("verified-glow inline-grid shrink-0 place-items-center", className)} style={{ width: size, height: size }}>
      <svg viewBox="0 0 24 24" width={size} height={size} aria-label="Verified">
        <circle cx="12" cy="12" r="10" fill="#1d9bf0" />
        <path fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" d="M7.2 12.2l3.1 3.1 6.4-6.6" />
      </svg>
    </span>
  );
}

/** Display name with role color/gradient + badges */
export default function NameTag({
  userId,
  className,
  badges = true,
  badgeSize = "sm",
  fallbackColor,
  maxBadges = 6,
  wrap = false,
}: {
  userId: string;
  className?: string;
  badges?: boolean;
  badgeSize?: "sm" | "md" | "lg";
  fallbackColor?: string;
  maxBadges?: number;
  /** Let the name and badges wrap instead of overflowing a narrow card. */
  wrap?: boolean;
}) {
  const p = useApp((s) => s.profiles[userId]);
  const role = (p?.site_role ?? "member") as SiteRole;
  const info = ROLE_INFO[role] ?? ROLE_INFO.member;
  // Colored / font / animated username (user's own choice beats role styling)
  const nameStyle = normalizeNameStyle(p?.name_style);
  const styled = !isDefaultNameStyle(nameStyle);
  const fx = styled ? nameStyleProps(nameStyle) : null;
  // private per-device nickname (friend notes) replaces the display name for you only
  const nickname = useFriendNotes((s) => nicknameFor(s.byUser, userId));
  const displayName = nickname ?? p?.display_name ?? "…";
  return (
    <span className={cn(wrap ? "flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5" : "inline-flex min-w-0 items-center gap-1", className)}>
      <span
        data-i18n-skip
        title={nickname ? (p?.display_name ?? undefined) : undefined}
        className={cn("min-w-0 truncate", wrap && "max-w-full", styled ? fx?.className : info.nameClass)}
        style={styled ? (fx?.style as React.CSSProperties) : !info.nameClass && fallbackColor ? { color: fallbackColor } : undefined}
      >
        {styled && nameStyle.effect === "wave" ? (
          <FxLetters text={displayName} />
        ) : (
          displayName
        )}
      </span>
      {p?.is_bot && <span className="shrink-0 rounded bg-accent px-1 text-[9px] leading-[14px] font-black text-white">BOT</span>}
      {badges && (() => {
        const plan = activePlan(p);
        if (!plan) return null;
        return (
          <>
            <span className="shrink-0 text-[0.9em]" title="Nexus Lighting Premium" style={{ filter: "drop-shadow(0 0 6px #faa61a)" }}>
              ⭐
            </span>
            {plan.emoji !== "⭐" && (
              <span className="shrink-0 text-[0.85em]" title={plan.name} style={{ filter: `drop-shadow(0 0 4px ${plan.color})` }}>
                {plan.emoji}
              </span>
            )}
          </>
        );
      })()}
      {badges && <Badges userId={userId} size={badgeSize} max={maxBadges} />}
    </span>
  );
}
