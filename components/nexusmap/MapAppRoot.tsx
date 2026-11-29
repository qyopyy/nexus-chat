"use client";

import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, isConfigured } from "@/lib/supabase";
import { mfaNeedsChallenge } from "@/lib/mfa";
import { useApp } from "@/store/app";
import { loadProfiles, refreshFriends } from "@/lib/data";
import AuthScreen, { ResetPasswordScreen } from "@/components/AuthScreen";
import Toasts from "@/components/ui/Toasts";
import NexusMap from "./NexusMap";

/**
 * Nexus Map as its own page / app (`/map`, the Map IPA and APK). The map works without an account. Signing in with a
 * Nexus account adds friends on the map, sharing your location and Spotify, so those open the sign-in screen on demand.
 */
export default function MapAppRoot() {
  const [session, setSession] = useState<Session | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [needsMfa, setNeedsMfa] = useState(false);
  const userId = session?.user?.id ?? null;

  useEffect(() => {
    if (!isConfigured) return;
    void supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === "PASSWORD_RECOVERY") setRecovering(true);
      setSession(s);
      if (s) setAuthOpen(false);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) {
      setNeedsMfa(false);
      useApp.setState({ userId: null });
      return;
    }
    let cancelled = false;
    void mfaNeedsChallenge().then((n) => !cancelled && setNeedsMfa(n));
    return () => {
      cancelled = true;
    };
  }, [session]);

  useEffect(() => {
    if (!userId || needsMfa) return;
    let cancelled = false;
    useApp.setState({ userId });
    void Promise.all([loadProfiles([userId]), refreshFriends()]).catch(() => undefined).finally(() => {
      if (!cancelled) useApp.setState({ bootstrapped: true });
    });
    return () => {
      cancelled = true;
    };
  }, [userId, needsMfa]);

  if (recovering && session) return <ResetPasswordScreen onDone={() => setRecovering(false)} />;
  if (session && needsMfa) return <AuthScreen initialMode="mfa" />;

  return (
    <>
      <NexusMap onSignIn={isConfigured ? () => setAuthOpen(true) : undefined} />
      {authOpen && !session && (
        <div className="fixed inset-0 z-[2000] bg-[#05100c]">
          <AuthScreen initialMode="login" />
          <button type="button" onClick={() => setAuthOpen(false)} className="fixed left-3 z-[2001] rounded-full bg-black/80 px-4 py-2 text-sm font-bold text-white shadow-lg" style={{ top: "calc(env(safe-area-inset-top) + 8px)" }}>
            ← Back to map
          </button>
        </div>
      )}
      <Toasts />
    </>
  );
}
