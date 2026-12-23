"use client";

// Standalone Nexus Drive app root (1.58.0) — /drive/app boots straight into
// Drive full-screen: no chat chrome, no app grid. Same Supabase backend and
// session as the main app (the session is shared per origin), with the same
// gates as the Snap standalone shell: sign-in → MFA challenge → bootstrap →
// the app itself. Modelled on SnapAppRoot.

import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, isConfigured } from "@/lib/supabase";
import { startLiveUpdates } from "@/lib/liveUpdate";
import { mfaNeedsChallenge } from "@/lib/mfa";
import { useApp } from "@/store/app";
import { loadProfiles, refreshChatList } from "@/lib/data";
import AuthScreen, { ResetPasswordScreen } from "@/components/AuthScreen";
import SetupScreen from "@/components/SetupScreen";
import Toasts from "@/components/ui/Toasts";
import DriveApp from "@/components/apps/DriveApp";

/** Standalone Nexus Drive shell (`/drive/app`, the Drive IPA + PWA): Drive first, same Nexus account and vault. */
export default function DriveAppRoot() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [recovering, setRecovering] = useState(false);
  const [needsMfa, setNeedsMfa] = useState(false);
  const bootstrapped = useApp((s) => s.bootstrapped);
  const userId = session?.user?.id ?? null;

  useEffect(() => startLiveUpdates(), []);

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
    <div className="grid h-dvh place-items-center bg-side">
      <div className="flex flex-col items-center gap-3">
        <img src="/icon-192.png" alt="" className="size-16 rounded-2xl shadow-lg" />
        <div className="size-8 animate-spin rounded-full border-4 border-accent border-t-transparent" />
        <div className="text-sm text-sub">Opening Nexus Drive…</div>
      </div>
    </div>
  );
  if (!isConfigured) return <SetupScreen />;
  if (session === undefined) return spinner;
  if (recovering && session) return <ResetPasswordScreen onDone={() => setRecovering(false)} />;
  if (!session)
    return (
      <div className="h-dvh [&>.auth-bg]:pt-14 max-[380px]:[&>.auth-bg]:pt-12">
        <AuthScreen initialMode="login" />
        <div className="pointer-events-none fixed inset-x-3 z-[60] rounded-2xl bg-black/85 px-3 py-1.5 text-center text-white shadow-lg" style={{ top: "calc(env(safe-area-inset-top) + 6px)" }}>
          <b className="text-xs tracking-wide sm:text-sm">NEXUS DRIVE</b>
          <p className="text-[10px] leading-snug text-white/70 sm:text-[11px]">Sign in with your Nexus account. Your files, music and share links are right here.</p>
        </div>
      </div>
    );
  if (needsMfa) return <AuthScreen initialMode="mfa" />;
  if (!bootstrapped) return spinner;

  return (
    <div className="h-dvh bg-side text-txt">
      <DriveApp
        mobile
        onBack={() => {
          window.location.href = "/";
        }}
      />
      <Toasts />
    </div>
  );
}
