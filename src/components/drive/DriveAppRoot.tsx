"use client";

// Standalone Nexus Drive app root (1.58.0) — /drive/app boots straight into
// Drive full-screen: no chat chrome, no app grid. Same Supabase backend and
// session as the main app (the session is shared per origin), with the same
// gates as the Snap standalone shell: sign-in → MFA challenge → bootstrap →
// the app itself. Modelled on SnapAppRoot.

import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { Lock } from "lucide-react";
import { supabase, isConfigured } from "@/lib/supabase";
import { startLiveUpdates } from "@/lib/liveUpdate";
import { mfaNeedsChallenge } from "@/lib/mfa";
import { useApp } from "@/store/app";
import { loadProfiles, refreshChatList } from "@/lib/data";
import AuthScreen, { ResetPasswordScreen } from "@/components/AuthScreen";
import SetupScreen from "@/components/SetupScreen";
import Toasts from "@/components/ui/Toasts";
import DriveApp from "@/components/apps/DriveApp";

/** Standalone idle auto-lock flag key — shared with DriveSettingsPanel (1.69.0). */
const AUTOLOCK_KEY = "nexus.drive.autolock.v1";
const AUTOLOCK_MS = 5 * 60_000;

/** Standalone Nexus Drive shell (`/drive/app`, the Drive IPA + PWA): Drive first, same Nexus account and vault. */
export default function DriveAppRoot() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [recovering, setRecovering] = useState(false);
  const [needsMfa, setNeedsMfa] = useState(false);
  const [locked, setLocked] = useState(false);
  const [lockPw, setLockPw] = useState("");
  const [lockErr, setLockErr] = useState("");
  const [lockBusy, setLockBusy] = useState(false);
  const bootstrapped = useApp((s) => s.bootstrapped);
  const userId = session?.user?.id ?? null;

  // Idle auto-lock (1.69.0): after 5 quiet minutes the standalone app hides
  // behind a lock screen; the account password (never stored) re-enters via
  // the normal auth flow. Toggle lives in Drive settings → "Auto-lock".
  useEffect(() => {
    if (!session || locked) return;
    let last = Date.now();
    const bump = () => {
      last = Date.now();
    };
    const evs = ["pointerdown", "keydown", "touchstart"] as const;
    evs.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const t = setInterval(() => {
      let enabled = true;
      try {
        enabled = localStorage.getItem(AUTOLOCK_KEY) !== "0";
      } catch {
        /* ignore */
      }
      if (enabled && Date.now() - last > AUTOLOCK_MS) setLocked(true);
    }, 20_000);
    return () => {
      evs.forEach((e) => window.removeEventListener(e, bump));
      clearInterval(t);
    };
  }, [session, locked]);

  const unlock = async () => {
    const email = session?.user?.email;
    if (!email || !lockPw) return;
    setLockBusy(true);
    setLockErr("");
    const { error } = await supabase.auth.signInWithPassword({ email, password: lockPw });
    setLockBusy(false);
    if (error) {
      setLockErr("That password didn't work — try again.");
      return;
    }
    setLockPw("");
    setLocked(false);
  };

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
  if (locked)
    return (
      <div className="grid h-dvh place-items-center bg-side p-5 text-txt">
        <div className="w-full max-w-sm rounded-3xl bg-chat p-6 text-center shadow-2xl ring-1 ring-line">
          <span className="mx-auto grid size-14 place-items-center rounded-full bg-accent/15 text-accent">
            <Lock className="size-6" />
          </span>
          <h1 className="mt-3 text-lg font-bold">Drive is locked</h1>
          <p className="mt-1 text-sm text-sub">
            Locked after 5 quiet minutes. Enter your Nexus password to keep going — it&apos;s checked with Nexus and never stored.
          </p>
          <p className="mt-2 truncate text-xs text-faint">{session.user.email}</p>
          <input
            type="password"
            autoFocus
            value={lockPw}
            onChange={(e) => setLockPw(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void unlock();
            }}
            placeholder="Account password"
            autoComplete="current-password"
            className="mt-3 w-full rounded-full bg-side px-4 py-3 text-base outline-none ring-accent focus:ring-2"
            aria-label="Account password"
          />
          {lockErr && <p className="mt-2 text-sm text-red-400">{lockErr}</p>}
          <button onClick={() => void unlock()} disabled={lockBusy || !lockPw} className="mt-3 w-full rounded-full bg-accent py-3 font-bold text-white disabled:opacity-50">
            {lockBusy ? "Checking…" : "Unlock"}
          </button>
          <button
            onClick={() => void supabase.auth.signOut()}
            className="mt-2 w-full rounded-full bg-side py-2.5 text-sm font-semibold text-sub"
          >
            Sign out instead
          </button>
          <p className="mt-3 text-[11px] leading-relaxed text-faint">You can turn auto-lock off in Drive settings → “Auto-lock the Drive app”.</p>
        </div>
        <Toasts />
      </div>
    );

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
