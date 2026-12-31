"use client";

// Standalone Nexus Drive app root (1.58.0) — /drive/app boots straight into
// Drive full-screen: no chat chrome, no app grid. Same Supabase backend and
// session as the main app (the session is shared per origin), with the same
// gates as the Snap standalone shell: sign-in → MFA challenge → bootstrap →
// the app itself. Modelled on SnapAppRoot.

import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { Lock, RefreshCw } from "lucide-react";
import { supabase, isConfigured } from "@/lib/supabase";
import { pendingUpdateBuild, reloadToUpdate, startLiveUpdates } from "@/lib/liveUpdate";
import { mfaNeedsChallenge } from "@/lib/mfa";
import { checkPassword } from "@/lib/passwordCheck";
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
  // Update-waiting hint (v1.72.0): Gentle Updates — we only ever PROMPT;
  // the refresh happens when the user taps it, never automatically.
  const [updateWaiting, setUpdateWaiting] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setUpdateWaiting(pendingUpdateBuild() !== null), 20_000);
    return () => clearInterval(t);
  }, []);
  // Pull-to-refresh (v1.72.0): a deliberate pull past the top reloads the
  // shell (a manual refresh — the only way updates ever apply here).
  const pullStart = useRef<number | null>(null);
  const [pullPx, setPullPx] = useState(0);
  const onTouchStart = (e: React.TouchEvent) => {
    pullStart.current = e.touches[0]?.clientY ?? null;
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (pullStart.current == null) return;
    const scroller = document.querySelector<HTMLElement>("[data-drive-scroll]");
    const atTop = !scroller || scroller.scrollTop <= 0;
    const dy = (e.touches[0]?.clientY ?? 0) - pullStart.current;
    setPullPx(atTop && dy > 0 ? Math.min(90, dy * 0.5) : 0);
  };
  const onTouchEnd = () => {
    if (pullPx >= 70) window.location.reload();
    setPullPx(0);
    pullStart.current = null;
  };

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
    const answer = await checkPassword(email, lockPw).catch(() => ({ ok: false as const, wrong: false }));
    setLockBusy(false);
    if (!answer.ok) {
      setLockErr(answer.wrong ? "That password didn't work. Try again." : "Your password couldn't be checked. Check your connection and try again.");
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

  // Vibely loading skeleton (v1.72.0): pure-black shell with pulsing panels,
  // shaped like the Drive home so first paint already feels like Drive.
  const spinner = (
    <div className="h-dvh bg-black p-4 text-white" aria-busy="true" aria-label="Opening Nexus Drive">
      <div className="mx-auto max-w-3xl space-y-3">
        <div className="flex items-center gap-3">
          <img src="/icon-1024.png" alt="" className="size-10 rounded-xl" />
          <div className="h-5 w-32 animate-pulse rounded-full bg-[#1c1c1e]" />
          <div className="ml-auto size-9 animate-pulse rounded-full bg-[#1c1c1e]" />
        </div>
        <div className="h-24 animate-pulse rounded-3xl bg-[#1c1c1e]" />
        <div className="flex gap-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-7 w-20 animate-pulse rounded-full bg-[#1c1c1e]" />
          ))}
        </div>
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex items-center gap-3 rounded-2xl bg-[#1c1c1e] px-3 py-3">
            <div className="size-10 shrink-0 animate-pulse rounded-xl bg-white/10" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="h-3.5 w-2/5 animate-pulse rounded-full bg-white/10" />
              <div className="h-3 w-1/4 animate-pulse rounded-full bg-white/5" />
            </div>
          </div>
        ))}
        <p className="pt-1 text-center text-xs text-white/40">Opening Nexus Drive…</p>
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
            onClick={() => void supabase.auth.signOut({ scope: "local" })}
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
    <div className="h-dvh bg-side text-txt" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
      {pullPx > 4 && (
        <div className="pointer-events-none fixed inset-x-0 top-0 z-[70] flex justify-center" style={{ transform: `translateY(${pullPx - 24}px)` }} aria-hidden>
          <span className="grid size-9 place-items-center rounded-full bg-accent text-white shadow-xl">
            <RefreshCw className={`size-4 ${pullPx >= 70 ? "rotate-180 transition-transform" : ""}`} />
          </span>
        </div>
      )}
      {updateWaiting && (
        <div className="fixed inset-x-3 bottom-3 z-[70] flex items-center gap-3 rounded-2xl bg-black/90 px-4 py-3 text-white shadow-2xl ring-1 ring-white/15" role="status">
          <span className="min-w-0 flex-1 text-sm">
            <b>A new Nexus Drive version is ready.</b>
            <span className="block text-xs text-white/60">Nothing reloads until you say so — your playback and uploads are safe.</span>
          </span>
          <button
            onClick={() => {
              if (!reloadToUpdate()) window.location.reload();
            }}
            className="shrink-0 rounded-full bg-accent px-4 py-2 text-sm font-bold text-white"
          >
            Refresh now
          </button>
        </div>
      )}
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
