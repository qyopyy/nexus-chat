"use client";

/** Achievements block (v1.70.0) — shown on your own profile card.
 *  Server counts are exact; two badges are device-local and say so. */

import { useEffect, useState } from "react";
import { useApp } from "@/store/app";
import { friendIds } from "@/lib/data";
import { ACHIEVEMENTS, gatherSignals, type AchievementSignals } from "@/lib/achievements";
import { cn } from "@/lib/utils";

export default function AchievementsBlock() {
  const me = useApp((s) => s.userId);
  const spaceMembers = useApp((s) => s.spaceMembers);
  const [signals, setSignals] = useState<AchievementSignals | null>(null);

  useEffect(() => {
    if (!me) return;
    let alive = true;
    const serversJoined = Object.values(spaceMembers).filter((arr) => arr.some((m) => m.user_id === me)).length;
    void gatherSignals(me, { serversJoined, friends: friendIds().length }).then((s) => {
      if (alive) setSignals(s);
    });
    return () => {
      alive = false;
    };
  }, [me, spaceMembers]);

  if (!me || !signals) return null;
  const earned = ACHIEVEMENTS.filter((a) => a.earned(signals));

  return (
    <div className="mb-3">
      <div className="mb-1.5 flex items-baseline gap-2">
        <span className="text-xs font-bold tracking-wide text-sub uppercase">Achievements</span>
        <span className="text-[11px] text-sub">
          {earned.length}/{ACHIEVEMENTS.length} earned
        </span>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {ACHIEVEMENTS.map((a) => {
          const got = a.earned(signals);
          const prog = a.progress(signals);
          return (
            <div
              key={a.id}
              title={`${a.label} — ${a.hint}${got ? " · Earned" : ` · ${prog.now}/${prog.goal}`}${a.source === "device" ? " · Counts this device" : ""}`}
              className={cn("flex flex-col items-center gap-0.5 rounded-lg px-1 py-2 text-center", got ? "bg-accent/15 ring-1 ring-accent/30" : "bg-black/25 opacity-55")}
            >
              <span className="text-xl leading-none">{a.icon}</span>
              <span className="w-full truncate text-[10px] font-bold">{a.label}</span>
              {!got && (
                <span className="text-[9px] font-semibold text-sub tabular-nums">
                  {prog.now}/{prog.goal}
                </span>
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-1 text-[10px] text-sub">Counts come from the server, except 🎙️ Voice on and 🔥 7-day streak, which are counted on this device.</p>
    </div>
  );
}
