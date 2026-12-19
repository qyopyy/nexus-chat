"use client";

import { useMemo } from "react";
import { Aperture, Clapperboard, Headphones, LayoutGrid, MessageCircle, UserRound } from "lucide-react";
import { useGames } from "@/store/games";
import { useApp } from "@/store/app";
import { haptic } from "@/lib/haptics";
import { musicHome } from "@/store/music";
import { videosHome } from "@/store/studio";
import { gramHome } from "@/lib/gram";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/store";
import Avatar from "@/components/ui/Avatar";

type Tab = "chats" | "spaces" | "gram" | "videos" | "music" | "friends" | "me";

export default function TabBar() {
  const t = useT();
  const tab = useApp((s) => s.mobileTab);
  const playing = useGames((s) => s.playing);
  const me = useApp((s) => s.userId);
  const unread = useApp((s) => s.unread);
  const chatList = useApp((s) => s.chatList);
  const channels = useApp((s) => s.channels);
  const friendships = useApp((s) => s.friendships);

  // Telegram-style: show the total number of unread messages, not just how many chats
  const chatBadge = useMemo(() => chatList.reduce((n, c) => n + (unread[c.id] ?? 0), 0), [chatList, unread]);
  const spaceBadge = useMemo(
    () => Object.values(channels).reduce((n, list) => n + list.reduce((m, c) => m + (unread[c.id] ?? 0), 0), 0),
    [channels, unread],
  );
  const pending = friendships.filter((f) => f.status === "pending" && f.addressee_id === me).length;

  const items: { id: Tab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: "chats", label: "Chats", icon: <MessageCircle className="size-[22px] max-[360px]:size-[20px]" strokeWidth={1.9} />, badge: chatBadge },
    { id: "spaces", label: "Servers", icon: <LayoutGrid className="size-[22px] max-[360px]:size-[20px]" strokeWidth={1.9} />, badge: spaceBadge },
    { id: "gram", label: "Gram", icon: <Aperture className="size-[22px] max-[360px]:size-[20px]" strokeWidth={1.9} /> },
    { id: "videos", label: "Videos", icon: <Clapperboard className="size-[22px] max-[360px]:size-[20px]" strokeWidth={1.9} /> },
    { id: "music", label: "Music", icon: <Headphones className="size-[22px] max-[360px]:size-[20px]" strokeWidth={1.9} /> },
    {
      id: "me",
      label: "You",
      badge: pending,
      icon: me ? <Avatar userId={me} size={26} plain className={cn("rounded-full", tab === "me" && "ring-2 ring-accent")} /> : <UserRound className="size-[22px]" />,
    },
  ];

  if (playing) return null;
  return (
    <nav className="tabbar relative z-30 shrink-0 border-t border-white/[.07] bg-side/90 pb-safe shadow-[0_-8px_24px_rgb(0_0_0_/_0.18)] backdrop-blur-2xl">
      <div className="mx-auto flex max-w-lg">
        {items.map((it) => {
          const active = tab === it.id || (it.id === "music" && tab === "games") || (it.id === "me" && tab === "apps");
          return (
            <button
              key={it.id}
              onClick={() => {
                if (active) {
                  // tap active tab again → pop to root (iOS behaviour)
                  if (it.id === "spaces") useApp.setState({ spaceId: null });
                  if (it.id === "music") musicHome();
                  if (it.id === "videos") videosHome();
                  if (it.id === "gram") gramHome();
                  window.dispatchEvent(new CustomEvent("nexus:scrolltop"));
                } else haptic.select();
                useApp.setState({ mobileTab: it.id, mobileSidebar: true });
              }}
              className={cn("relative flex min-h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 pt-1.5 pb-1 transition active:scale-90", active ? "text-accent" : "text-sub")}
              aria-label={t(it.label)}
            >
              <span className="relative grid size-7 place-items-center">
                {it.icon}
                {!!it.badge && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[18px] rounded-full bg-dnd px-1 text-center text-[11px] leading-[18px] font-bold text-white ring-2 ring-side">
                    {it.badge > 99 ? "99+" : it.badge}
                  </span>
                )}
              </span>
              <span className="max-w-full truncate text-[10px] font-semibold tracking-wide max-[360px]:text-[9px]">{t(it.label)}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
