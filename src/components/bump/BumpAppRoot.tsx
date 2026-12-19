"use client";

import { useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import {
  MapPinned,
  MessageCircle,
  Music2,
  Shield,
  UserPlus,
  UserRound,
  UsersRound,
} from "lucide-react";
import { supabase, isConfigured } from "@/lib/supabase";
import { startLiveUpdates } from "@/lib/liveUpdate";
import { startCapgo } from "@/lib/capgo";
import { mfaNeedsChallenge } from "@/lib/mfa";
import { useApp } from "@/store/app";
import { loadProfiles, refreshFriends } from "@/lib/data";
import { refreshBadges } from "@/lib/admin";
import { useRealtime } from "@/lib/realtime";
import { bumpInbox } from "@/lib/bump";
import AuthScreen, { ResetPasswordScreen } from "@/components/AuthScreen";
import SetupScreen from "@/components/SetupScreen";
import BumpHub from "@/components/bump/BumpHub";
import BumpMiniPlayer from "@/components/bump/BumpMiniPlayer";
import Toasts from "@/components/ui/Toasts";
import EffectsLayer from "@/components/effects/EffectsLayer";
import { cn } from "@/lib/utils";

type Nav = "nearby" | "friends" | "groups" | "music" | "profile" | "messages" | "settings";

/** Standalone Wump IPA shell (`/wump/app` or `/bump/app`). */
export default function BumpAppRoot() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [recovering, setRecovering] = useState(false);
  const [needsMfa, setNeedsMfa] = useState(false);
  const [nav, setNav] = useState<Nav>("nearby");
  const [unreadChat, setUnreadChat] = useState(0);
  const bootstrapped = useApp((s) => s.bootstrapped);
  const friendships = useApp((s) => s.friendships);
  const userId = session?.user?.id ?? null;

  const pendingFriends = useMemo(
    () => friendships.filter((f) => f.status === "pending" && f.addressee_id === userId).length,
    [friendships, userId],
  );

  useEffect(() => startLiveUpdates(), []);
  useEffect(() => startCapgo(), []);
  useRealtime(bootstrapped && userId && !needsMfa ? userId : null);

  useEffect(() => {
    if (!isConfigured) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === "PASSWORD_RECOVERY") setRecovering(true);
      setSession(s);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) {
      setNeedsMfa(false);
      return;
    }
    let cancelled = false;
    void mfaNeedsChallenge().then((n) => {
      if (!cancelled) setNeedsMfa(n);
    });
    return () => {
      cancelled = true;
    };
  }, [session]);

  useEffect(() => {
    if (!userId || needsMfa) return;
    let cancelled = false;
    useApp.setState({ userId, hub: "bump", bootstrapped: false });
    void (async () => {
      await Promise.all([loadProfiles([userId]), refreshFriends(), refreshBadges()]);
      if (!cancelled) useApp.setState({ bootstrapped: true });
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, needsMfa]);

  useEffect(() => {
    if (!userId || needsMfa || !bootstrapped) return;
    let cancelled = false;
    const tick = () => {
      void bumpInbox()
        .then((rows) => {
          if (cancelled) return;
          setUnreadChat(rows.reduce((n, r) => n + (r.unread || 0), 0));
        })
        .catch(() => {
          /* ignore */
        });
    };
    tick();
    const t = setInterval(() => {
      if (document.visibilityState === "hidden") return;
      tick();
    }, 30_000);
    const onVis = () => document.visibilityState === "visible" && tick();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [userId, needsMfa, bootstrapped, nav]);

  if (!isConfigured) return <SetupScreen />;
  if (session === undefined) {
    return (
      <div className="wump-vice fixed inset-0 grid place-items-center">
        <div className="size-10 animate-spin rounded-full border-4 border-[#00e5ff] border-t-transparent" />
      </div>
    );
  }
  if (recovering && session) return <ResetPasswordScreen onDone={() => setRecovering(false)} />;
  if (!session) return <AuthScreen initialMode="login" />;
  if (needsMfa) return <AuthScreen initialMode="mfa" />;
  if (!bootstrapped) {
    return (
      <div className="wump-vice fixed inset-0 grid place-items-center">
        <div className="size-10 animate-spin rounded-full border-4 border-[#00e5ff] border-t-transparent" />
      </div>
    );
  }

  const items: { id: Nav; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: "nearby", label: "Map", icon: <MapPinned className="size-5" /> },
    { id: "friends", label: "Friends", icon: <UserPlus className="size-5" />, badge: pendingFriends },
    { id: "messages", label: "Chat", icon: <MessageCircle className="size-5" />, badge: unreadChat },
    { id: "groups", label: "Groups", icon: <UsersRound className="size-5" /> },
    { id: "music", label: "Music", icon: <Music2 className="size-5" /> },
    { id: "profile", label: "Me", icon: <UserRound className="size-5" /> },
    { id: "settings", label: "Privacy", icon: <Shield className="size-5" /> },
  ];

  return (
    <div
      className="wump-vice fixed inset-0 overflow-hidden text-txt"
      style={{ ["--wump-dock" as string]: "calc(3.65rem + env(safe-area-inset-bottom, 0px))" }}
    >
      <div className="absolute inset-0 min-h-0">
        <BumpHub
          standalone
          hideChromeTabs
          initialTab={nav}
          onTabChange={(t) => {
            if (t === "social") setNav("friends");
            else if (
              t === "nearby" ||
              t === "friends" ||
              t === "groups" ||
              t === "music" ||
              t === "profile" ||
              t === "messages" ||
              t === "settings"
            ) {
              setNav(t);
            }
          }}
        />
      </div>

      <div className="pointer-events-none absolute inset-x-0 z-40" style={{ bottom: "var(--wump-dock)" }}>
        <div className="pointer-events-auto">
          <BumpMiniPlayer onOpen={() => setNav("music")} />
        </div>
      </div>

      <nav className="wump-dock absolute inset-x-0 bottom-0 z-40 pb-safe backdrop-blur-xl">
        <div className="mx-auto flex max-w-3xl overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {items.map((it) => {
            const active = nav === it.id;
            const badge = it.badge && it.badge > 0 ? it.badge : 0;
            return (
              <button
                key={it.id}
                type="button"
                onClick={() => setNav(it.id)}
                className={cn(
                  "relative flex min-h-12 min-w-[3.35rem] flex-1 flex-col items-center justify-center gap-0.5 px-1 pt-1.5 pb-1 transition",
                  active ? "text-[#7af6ff]" : "text-white/45",
                )}
              >
                <span className="relative">
                  {it.icon}
                  {badge > 0 && (
                    <span className="absolute -top-1.5 -right-2 grid min-w-[1rem] place-items-center rounded-full bg-[#ff2bd6] px-1 text-[9px] font-bold leading-none text-white">
                      {badge > 99 ? "99+" : badge}
                    </span>
                  )}
                </span>
                <span className="text-[10px] font-semibold tracking-wide">{it.label}</span>
                {active && <span className="absolute inset-x-4 bottom-0 h-0.5 rounded-full bg-[#ff2bd6] shadow-[0_0_10px_#ff2bd6]" />}
              </button>
            );
          })}
        </div>
      </nav>

      <Toasts />
      <EffectsLayer />
    </div>
  );
}
