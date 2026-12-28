"use client";

import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, isConfigured } from "@/lib/supabase";
import { startLiveUpdates } from "@/lib/liveUpdate";
import { useRealtime } from "@/lib/realtime";
import { atHome, homeLink } from "@/lib/homeAddress";
import { mfaNeedsChallenge } from "@/lib/mfa";
import { useApp } from "@/store/app";
import { loadProfiles, refreshChatList } from "@/lib/data";
import AuthScreen, { ResetPasswordScreen } from "@/components/AuthScreen";
import SetupScreen from "@/components/SetupScreen";
import Toasts from "@/components/ui/Toasts";
import SnapCamera from "./SnapCamera";
import SnapDropReceiver from "./SnapDropReceiver";
import SnapLock from "./SnapLock";
import { usePrefs } from "@/lib/snapPrefsStore";

/** Standalone Nexus Snap shell (`/snap` and `/snap/app`, the Snap IPA): camera first, same Nexus account and vault. */
export default function SnapAppRoot() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [recovering, setRecovering] = useState(false);
  const [needsMfa, setNeedsMfa] = useState(false);
  const bootstrapped = useApp((s) => s.bootstrapped);
  const userId = session?.user?.id ?? null;
  const prefs = usePrefs();

  useEffect(() => startLiveUpdates(), []);
  // incoming chat messages (voice replies) while Snap is the whole app
  useRealtime(userId && !needsMfa ? userId : null);

  const [elsewhere, setElsewhere] = useState(false);
  useEffect(() => setElsewhere(!atHome()), []);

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
    useApp.setState({ userId, bootstrapped: false });
    void (async () => {
      await Promise.all([loadProfiles([userId]), refreshChatList()]);
      if (!cancelled) useApp.setState({ bootstrapped: true });
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, needsMfa]);

  const spinner = (
    <div className="grid h-full place-items-center bg-black">
      <div className="size-10 animate-spin rounded-full border-4 border-white/70 border-t-transparent" />
    </div>
  );
  if (!isConfigured) return <SetupScreen />;
  if (elsewhere)
    return (
      <div className="grid h-full place-items-center bg-black px-6 text-center text-white">
        <div className="max-w-sm">
          <h1 className="text-xl font-bold">This is a copy</h1>
          <p className="mt-2 text-sm text-white/70">Nexus Snap lives at nexusproject.cc and in its own app. This page is somewhere else and doesn’t belong to Nexus, so don’t enter your password here.</p>
          <a className="mt-5 inline-flex min-h-11 items-center rounded-full bg-white px-5 text-sm font-bold text-black" href={homeLink("/snap/app")}>
            Go to the real Nexus Snap
          </a>
        </div>
      </div>
    );
  if (session === undefined) return spinner;
  if (recovering && session) return <ResetPasswordScreen onDone={() => setRecovering(false)} />;
  if (!session)
    return (
      <div className="h-full [&>.auth-bg]:pt-14 max-[380px]:[&>.auth-bg]:pt-12">
        <AuthScreen initialMode="login" />
        <div className="pointer-events-none fixed inset-x-3 z-[60] rounded-2xl bg-black/85 px-3 py-1.5 text-center text-white shadow-lg" style={{ top: "calc(env(safe-area-inset-top) + 6px)" }}>
          <b className="text-xs tracking-wide sm:text-sm">NEXUS CAMERA</b>
          <p className="text-[10px] leading-snug text-white/70 sm:text-[11px]">Sign in with your Nexus account. Photos and videos save to your Drive.</p>
        </div>
      </div>
    );
  if (needsMfa) return <AuthScreen initialMode="mfa" />;
  if (!bootstrapped) return spinner;

  return (
    <>
      <SnapCamera />
      {prefs.receiveDrops && <SnapDropReceiver />}
      <SnapLock lockOn={prefs.appLock} veilOn={prefs.privacyScreen} />
      <Toasts />
    </>
  );
}
