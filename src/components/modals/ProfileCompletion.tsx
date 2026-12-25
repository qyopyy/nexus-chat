"use client";

/**
 * Profile completion meter (1.98.0) — Settings → My Account, above the
 * other profile tools. Pure scoring lives in src/lib/nightly198.ts;
 * this gathers the facts from my profile + appearance and renders the
 * bar with a hint for every missing piece.
 */

import { CheckCircle2, Circle } from "lucide-react";
import { useApp } from "@/store/app";
import { geniusFromAppearance } from "@/lib/genius";
import { isDefaultNameStyle, normalizeNameStyle } from "@/lib/profileStyle";
import { profileCompletion } from "@/lib/nightly198";

export default function ProfileCompletion() {
  const me = useApp((s) => (s.userId ? s.profiles[s.userId] : undefined));
  if (!me) return null;
  const genius = geniusFromAppearance(me.appearance);
  const { pct, items } = profileCompletion({
    displayName: me.display_name ?? "",
    username: me.username ?? "",
    avatarUrl: me.avatar_url,
    bannerSet: !!me.banner_url || !!me.banner_color,
    bio: me.bio ?? "",
    nameStyled: !isDefaultNameStyle(normalizeNameStyle(me.name_style)),
    frameSet: !!me.profile_border || !!me.profile_effect,
    geniusSet: !!genius.songUrl || genius.lines.length > 0,
    showcaseSet: genius.showcase.length > 0,
    linkSet: (me.links?.length ?? 0) > 0,
  });
  return (
    <div>
      <div className="mb-2 text-xs font-bold tracking-wide text-sub uppercase">Profile completion</div>
      <div className="flex items-center gap-3">
        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-rail" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Profile completion">
          <div className="h-full rounded-full bg-gradient-to-r from-accent to-emerald-400 transition-all" style={{ width: `${pct}%` }} />
        </div>
        <span className="text-sm font-black tabular-nums">{pct}%</span>
      </div>
      {pct === 100 ? (
        <p className="mt-2 text-sm text-emerald-300">Profile complete — every section is filled in. 🎉</p>
      ) : (
        <ul className="mt-2 grid gap-1 sm:grid-cols-2">
          {items.map((i) => (
            <li key={i.id} className="flex items-start gap-1.5 text-sm" title={i.done ? i.label : i.hint}>
              {i.done ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-400" /> : <Circle className="mt-0.5 size-4 shrink-0 text-sub" />}
              <span className={i.done ? "text-sub line-through" : ""}>{i.label}</span>
              {!i.done && <span className="text-xs text-sub">— {i.hint}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
