"use client";

import { useEffect, useState } from "react";
import { Crown, MessageSquare } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/store/app";
import { openConversation } from "@/lib/data";
import { myRank } from "@/lib/admin";
import { isFounderRank } from "@/lib/theme";
import { founderStatRows, type AdminHealth } from "@/lib/homeWidgets";
import { publishWidgetSnapshot } from "@/lib/widgetBridge";
import { usePrefs } from "@/store/prefs";
import { challengeFor, challengeStreak, playedToday } from "@/lib/dailyChallenge";
import { loadPlayStreaks, type PlayStreakMap } from "@/lib/megaTools";
import { Flame, Gamepad2 } from "lucide-react";

/**
 * Home widgets strip (chat home, under the Device bar):
 *  - New Chats: newest conversations + unread counts; also publishes the snapshot the
 *    phone home-screen widget renders (via the shell's NexusWidget plugin when present).
 *  - Founder widget: FOUNDER rank 5 ONLY — it is not rendered at all for anyone else.
 *    Numbers come from the staff-gated /api/admin/health route; anything it doesn't
 *    provide (requests today) shows "—" rather than an invented figure.
 */
export default function HomeWidgets() {
  const userId = useApp((s) => s.userId);
  const chatList = useApp((s) => s.chatList);
  const profiles = useApp((s) => s.profiles);
  const unread = useApp((s) => s.unread);
  // Chat Lock (1.94.0 fix): locked chats are filtered out of everything
  // this component publishes or renders — the snapshot goes to the
  // phone's HOME-SCREEN widget (title + message preview), so a locked
  // chat leaking here put its last message on the lock screen's widget.
  const lockedChats = usePrefs((s) => s.locked);
  const widgetChats = chatList.filter((c) => !(lockedChats ?? []).includes(c.id));
  const founder = isFounderRank(myRank());
  const [health, setHealth] = useState<AdminHealth | null>(null);
  // Games streak widget (1.61.0): daily-challenge days + per-game play streaks, both device-local.
  const [gameDays, setGameDays] = useState<string[]>([]);
  const [playStreaks, setPlayStreaks] = useState<PlayStreakMap>({});
  useEffect(() => {
    try {
      setGameDays(JSON.parse(localStorage.getItem("nexus:games:challenge-days") ?? "[]") as string[]);
    } catch { /* private mode */ }
    setPlayStreaks(loadPlayStreaks());
  }, []);

  const titleOf = (c: (typeof chatList)[number]) => (c.kind === "dm" ? profiles[c.other_user_id ?? ""]?.display_name ?? "Direct message" : c.name ?? "Group");

  useEffect(() => {
    if (!userId) return;
    publishWidgetSnapshot(widgetChats, unread, (c) => titleOf(c as (typeof chatList)[number]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, widgetChats, unread]);

  useEffect(() => {
    if (!userId || !founder) return;
    let dead = false;
    const load = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        const res = await fetch("/api/admin/health", { headers: token ? { Authorization: `Bearer ${token}` } : undefined, cache: "no-store" }).catch(() => null);
        if (!dead && res?.ok) setHealth((await res.json()) as AdminHealth);
      } catch {
        /* widget keeps showing — */
      }
    };
    void load();
    const t = window.setInterval(() => void load(), 60_000);
    return () => {
      dead = true;
      window.clearInterval(t);
    };
  }, [userId, founder]);

  if (!userId) return null;
  const snapChats = widgetChats
    .filter((c) => c.last_message_at || (unread[c.id] ?? 0) > 0)
    .slice()
    .sort((a, b) => Date.parse(b.last_message_at ?? "") - Date.parse(a.last_message_at ?? ""))
    .slice(0, 5);

  return (
    <div className="space-y-2">
      <section className="rounded-2xl bg-rail px-3 py-2.5" aria-label="New chats">
        <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-sub uppercase">
          <MessageSquare className="size-3.5" /> New chats
        </div>
        {snapChats.length === 0 ? (
          <p className="mt-1.5 text-sm text-sub">No conversations yet.</p>
        ) : (
          <ul className="mt-1.5 divide-y divide-white/5">
            {snapChats.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => openConversation(c.id, null)} className="flex w-full items-center gap-2 py-1.5 text-left">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-txt">{titleOf(c)}</span>
                    <span className="block truncate text-xs text-sub">{c.last_message ?? ""}</span>
                  </span>
                  {(unread[c.id] ?? 0) > 0 && <span className="shrink-0 rounded-full bg-accent px-1.5 py-0.5 text-[0.65rem] font-bold text-white">{unread[c.id]}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl bg-rail px-3 py-2.5" aria-label="Games streaks">
        <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-sub uppercase">
          <Gamepad2 className="size-3.5" /> Games
          <button type="button" onClick={() => useApp.setState({ hub: "games" })} className="ml-auto font-semibold normal-case text-accent">
            Open Games
          </button>
        </div>
        {(() => {
          const streak = challengeStreak(gameDays);
          const done = playedToday(gameDays);
          const best = Object.values(playStreaks).reduce((m, s) => Math.max(m, s.longest), 0);
          const today = challengeFor();
          return (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-txt">
              <span className="flex items-center gap-1.5">
                <Flame className="size-4 text-orange-400" />
                {streak > 0 ? `${streak}-day challenge streak` : "No challenge streak yet"}
              </span>
              <span className="text-sub">{done ? "Today's challenge played ✓" : `Today's challenge: ${today.gameId} — not played yet`}</span>
              {best > 0 && <span className="text-sub">Best game streak: {best} days</span>}
            </div>
          );
        })()}
      </section>

      {founder && (
        <section className="rounded-2xl bg-rail px-3 py-2.5 ring-1 ring-amber-400/40" aria-label="Founder widget">
          <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-amber-300 uppercase">
            <Crown className="size-3.5" /> Founder
            <span className="font-semibold normal-case text-sub">only you see this</span>
          </div>
          <dl className="mt-2 grid grid-cols-2 gap-1.5">
            {founderStatRows(health).map((row) => (
              <div key={row.label} className="flex items-baseline justify-between gap-2 rounded-lg bg-menu px-2 py-1.5">
                <dt className="text-[0.65rem] leading-tight text-sub">{row.label}</dt>
                <dd className="text-sm font-bold whitespace-nowrap text-txt">{row.value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-1.5 text-[0.65rem] text-sub">Live · refreshes every minute</p>
        </section>
      )}
    </div>
  );
}
