"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import type { Session } from "@supabase/supabase-js";
import { supabase, isConfigured } from "@/lib/supabase";
import { startLiveUpdates } from "@/lib/liveUpdate";
import { startDataCounter } from "@/lib/dataCounter";
import { touchActivityStreak } from "@/lib/activityStreak";
import { startNetStatus } from "@/lib/netStatus";
import { startOutbox } from "@/lib/outbox";
import { installGlobalErrorLog } from "@/lib/diagLog";
import { startCapgo } from "@/lib/capgo";
import { mfaNeedsChallenge } from "@/lib/mfa";
import AuthScreen, { ResetPasswordScreen, type AuthMode } from "@/components/AuthScreen";
import ChatDeviceLock from "./ChatDeviceLock";
import SetupScreen from "@/components/SetupScreen";
import HomeLanding from "@/components/site/HomeLanding";
import ConnectionBanner from "@/components/ConnectionBanner";
import ErrorBoundary from "@/components/ErrorBoundary";
import IncidentBanner from "@/components/IncidentBanner";
import BootScreen from "@/components/ui/BootScreen";
import { startConnectionWatch } from "@/lib/reconnect";

const AppShell = dynamic(() => import("@/components/AppShell"), {
  ssr: false,
  loading: () => <BootScreen label="Opening Nexus" />,
});

export default function Root({ mode, initialVideo, initialRelease, initialGram, initialGramPost, initialGramContent, initialUntitled }: { mode?: AuthMode; initialVideo?: string; initialRelease?: string; initialGram?: string; initialGramPost?: string; initialGramContent?: string; initialUntitled?: string }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [recovering, setRecovering] = useState(false);
  const [needsMfa, setNeedsMfa] = useState(false);

  // Capacitor APK/IPA load the live site — reload when a new web deploy lands
  useEffect(() => startLiveUpdates(), []);
  useEffect(() => startDataCounter(), []);
  useEffect(() => {
    touchActivityStreak();
  }, []);
  useEffect(() => startConnectionWatch(), []);
  // Connection status center + offline outbox + local error log (1.31.0)
  useEffect(() => startNetStatus(), []);
  useEffect(() => startOutbox(), []);
  useEffect(() => installGlobalErrorLog(), []);
  // Capgo OTA: ready ping + background channel check
  useEffect(() => startCapgo(), []);

  // Standalone Wump IPA (UA BumpApp) always uses the slim /wump/app shell
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!/BumpApp/i.test(navigator.userAgent)) return;
    const p = window.location.pathname;
    if (p.startsWith("/wump/app") || p.startsWith("/bump/app")) return;
    window.location.replace("/wump/app" + window.location.search);
  }, []);

  // Standalone Nexus Link IPA stays on /bio/app (never the main chat shell)
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!/LinkBioApp|NexusLink/i.test(navigator.userAgent)) return;
    const p = window.location.pathname;
    if (p.startsWith("/bio/app") || p.startsWith("/bio/admin") || p.startsWith("/bio/")) return;
    window.location.replace("/bio/app" + window.location.search);
  }, []);

  // Standalone NexusGram IPA stays on /gram/app (never the main chat shell)
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!/NexusGram/i.test(navigator.userAgent)) return;
    const p = window.location.pathname;
    if (p === "/gram" || p.startsWith("/gram/")) return;
    window.location.replace("/gram/app" + window.location.search);
  }, []);

  // Standalone Nexus Drive IPA stays on /drive/app (never the main chat
  // shell) — 1.95.0: this guard was missing entirely, so the Drive shell
  // could wander into full Nexus Chat and never be pulled back.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!/NexusDrive/i.test(navigator.userAgent)) return;
    const p = window.location.pathname;
    if (p === "/drive" || p.startsWith("/drive/")) return;
    window.location.replace("/drive/app" + window.location.search);
  }, []);

  // Standalone 999 Studio IPA stays on /daw/app (never the main chat shell)
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!/NexusDaw/i.test(navigator.userAgent)) return;
    const p = window.location.pathname;
    if (p === "/daw" || p.startsWith("/daw/")) return;
    window.location.replace("/daw/app" + window.location.search);
  }, []);

  // Standalone Skypost IPA stays on /skypost/app (never the main chat shell)
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!/NexusSkypost/i.test(navigator.userAgent)) return;
    const p = window.location.pathname;
    if (p === "/skypost" || p.startsWith("/skypost/")) return;
    window.location.replace("/skypost/app" + window.location.search);
  }, []);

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

  // logged in on /login or /register → go home (unless MFA still required)
  useEffect(() => {
    if (session && mode && !needsMfa) window.history.replaceState(null, "", "/");
  }, [session, mode, needsMfa]);

  if (!isConfigured) return <><ConnectionBanner /><SetupScreen /></>;
  if (session === undefined) {
    return <BootScreen label="Checking your session" />;
  }
  if (recovering && session) return <><ConnectionBanner /><ResetPasswordScreen onDone={() => setRecovering(false)} /></>;
  // logged-out visitors on "/" in a normal browser see the homepage; the iPhone/Android/desktop apps and installed PWA go straight to sign-in
  if (!session && !mode && showLanding()) return <><ConnectionBanner /><HomeLanding /></>;
  if (!session) return <><ConnectionBanner /><AuthScreen initialMode={mode ?? "login"} /></>;
  if (needsMfa) return <><ConnectionBanner /><AuthScreen initialMode="mfa" /></>;
  return <><ConnectionBanner /><IncidentBanner /><ChatDeviceLock key={session.user.id} user={session.user.id}><ErrorBoundary variant="global" label="Nexus"><AppShell userId={session.user.id} initialVideo={initialVideo} initialRelease={initialRelease} initialGram={initialGram} initialGramPost={initialGramPost} initialGramContent={initialGramContent} initialUntitled={initialUntitled} /></ErrorBoundary></ChatDeviceLock></>;
}

function showLanding() {
  if (typeof window === "undefined") return false;
  if (window.location.pathname !== "/") return false;
  if (/NexusApp|NexusDesktop|Electron|BumpApp|WumpApp|LinkBioApp|NexusLink|NexusGram|NexusDrive|NexusDaw/i.test(navigator.userAgent)) return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (cap?.isNativePlatform?.()) return false;
  try {
    if (window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone) return false;
  } catch {
    /* ignore */
  }
  // deep links (?c=…, invites, OAuth returns) still go to sign-in
  if (window.location.search || window.location.hash) return false;
  return true;
}
