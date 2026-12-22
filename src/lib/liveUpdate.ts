"use client";

/**
 * Gentle updates (1.42.0). Capacitor shells and the web app load the live
 * website, so a Vercel deploy changes the code under an open app. Detection
 * stays fast (poll /api/version + Supabase Realtime release announces), but
 * applying an update is ALWAYS the user's move:
 *
 * - No automatic reloads — not on web, not in native shells, not on focus.
 * - A new build only raises the "Update available — refresh when ready"
 *   notice (UpdateReadyPill), or defers silently while the user is busy.
 * - Busy = in a call (incl. ringing), screen sharing, recording, an upload
 *   in flight, or unsent messages in the outbox. A deferred update
 *   surfaces as the notice as soon as the busy state clears.
 * - The one exception path is chunk-load recovery (a deploy removed the
 *   JS chunks this page is running): even that reloads only when idle —
 *   while busy it degrades to the same notice instead of dropping a call.
 */

import { isNativeApp } from "./useMobile";
import { checkCapgoUpdate, notifyCapgoAppReady } from "./capgo";
import { supabase } from "./supabase";
import { coalesce, tabHidden } from "./visiblePoll";
import { connectionHints, effectiveDataSaver, versionPollMs } from "./dataSaver";
import { useAppearance } from "@/store/appearance";
import {
  busyNotice, busyReasons, canApplyNow, decideUpdate, onUpdateBusyChange, registeredBusy,
  type ActivitySnapshot,
} from "./updateGate";
import { useCall } from "./call";
import { useOutbox } from "./outbox";
import { sleepPingSimDelay } from "./pingSim";

/** Merge every busy source into one snapshot (call store + outbox + registry). */
export function currentActivity(): ActivitySnapshot {
  let call = { status: "idle", ringing: false, screen: false, recording: false };
  try {
    const c = useCall.getState();
    call = {
      status: c.status,
      ringing: !!(c.incoming || c.outgoingRing),
      screen: !!c.localScreen,
      recording: !!c.recording,
    };
  } catch {
    /* call store not ready */
  }
  let unsent = 0;
  try {
    unsent = useOutbox.getState().entries.length;
  } catch {
    /* outbox not ready */
  }
  const reg = registeredBusy();
  return {
    callStatus: call.status,
    callRinging: call.ringing,
    screenSharing: call.screen || reg.screenSharing,
    recording: call.recording || reg.recording,
    uploadsInFlight: reg.uploadsInFlight,
    unsentQueued: unsent,
  };
}

/** tell every open Nexus (over Supabase Realtime) that this build is live — they re-check /api/version */
function announce(build: string) {
  if (!build || build === "dev") return;
  void supabase.rpc("announce_release", { p_build: build.slice(0, 64) }).then(
    () => undefined,
    () => undefined,
  );
}

const PENDING_KEY = "nexus.pendingUpdateBuild";

/** The build waiting for the user to refresh, if any (survives soft navigation). */
export function pendingUpdateBuild(): string | null {
  try {
    return sessionStorage.getItem(PENDING_KEY);
  } catch {
    return null;
  }
}

function setPendingUpdate(build: string | null) {
  try {
    if (build) sessionStorage.setItem(PENDING_KEY, build);
    else sessionStorage.removeItem(PENDING_KEY);
  } catch {
    /* storage unavailable */
  }
}

/** web + native: show the "update available" notice (UpdateReadyPill listens) */
function signalReady(build: string) {
  setPendingUpdate(build);
  try {
    window.dispatchEvent(new CustomEvent("nexus:update-ready", { detail: { build } }));
  } catch {
    /* old browsers */
  }
}

function signalDeferred(build: string) {
  setPendingUpdate(build);
  const reasons = busyReasons(currentActivity());
  try {
    window.dispatchEvent(
      new CustomEvent("nexus:update-deferred", { detail: { build, message: busyNotice(reasons) } }),
    );
  } catch {
    /* old browsers */
  }
}

/**
 * The pill's Refresh button (and any other manual apply). Reloads only when
 * nothing would be interrupted; while busy it keeps the update pending and
 * tells the user why. Returns true when the reload started.
 */
export function reloadToUpdate(): boolean {
  const gate = canApplyNow(currentActivity());
  if (!gate.ok) {
    const build = pendingUpdateBuild();
    if (build) signalDeferred(build);
    return false;
  }
  setPendingUpdate(null);
  reloadNow();
  return true;
}

const KEY = "nexus.liveBuild";
const CACHE_HOUR_KEY = "nexus.clientCacheHour";
/** Native shells still notice deploys quickly; realtime announce covers the rest. */
const POLL_MS_NATIVE = 45_000;
const POLL_MS_WEB = 90_000;
const HOUR_MS = 60 * 60_000;

type Version = { build: string; short?: string };

async function fetchVersion(): Promise<Version | null> {
  return coalesce("api-version", async () => {
    // High-Ping Tester (founder-only): a live run delays this client's
    // own version poll locally — same poll, same cadence, answered later.
    await sleepPingSimDelay();
    try {
      const r = await fetch("/api/version", { cache: "no-store" });
      if (!r.ok) return null;
      return (await r.json()) as Version;
    } catch {
      return null;
    }
  });
}

function reloadNow() {
  try {
    // Bust any WebView document cache
    const u = new URL(window.location.href);
    u.searchParams.set("_nx", String(Date.now()));
    window.location.replace(u.toString());
  } catch {
    window.location.reload();
  }
}

/**
 * One-shot recovery when a deploy invalidates an in-memory chunk (Arc/Chrome
 * show a blank "couldn't load" page). Gentle-update rule: while the user is
 * busy this must NOT reload — it raises the update notice instead, and the
 * guarded reload happens only when idle.
 */
function armChunkReload(getBuild: () => string | null) {
  const FLAG = "nexus.chunkReload";
  const onErr = (ev: ErrorEvent) => {
    const msg = String(ev.message || ev.error || "");
    const isChunk =
      /Loading chunk|ChunkLoadError|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
        msg,
      );
    if (!isChunk) return;
    const build = getBuild() ?? pendingUpdateBuild();
    if (!canApplyNow(currentActivity()).ok) {
      if (build) signalDeferred(build);
      return;
    }
    try {
      const last = Number(sessionStorage.getItem(FLAG) || 0);
      if (Date.now() - last < 20_000) return; // avoid reload loops
      sessionStorage.setItem(FLAG, String(Date.now()));
    } catch {
      return; // storage blocked — don't risk a reload loop
    }
    reloadNow();
  };
  const onRej = (ev: PromiseRejectionEvent) => {
    const reason = ev.reason;
    const msg = typeof reason === "string" ? reason : String(reason?.message ?? reason ?? "");
    onErr(new ErrorEvent("error", { message: msg }));
  };
  window.addEventListener("error", onErr);
  window.addEventListener("unhandledrejection", onRej);
  return () => {
    window.removeEventListener("error", onErr);
    window.removeEventListener("unhandledrejection", onRej);
  };
}

/**
 * "Check for updates" button: a manual check. When a newer build exists it
 * reloads into it (the user asked) — unless they're busy, in which case the
 * update is parked behind the notice and reported as "deferred".
 */
export async function checkForUpdateNow(): Promise<"updated" | "latest" | "offline" | "deferred"> {
  const v = await fetchVersion();
  if (!v?.build) return "offline";
  let prev: string | null = null;
  try {
    prev = localStorage.getItem(KEY);
    localStorage.setItem(KEY, v.build);
  } catch {
    /* private mode */
  }
  if (prev && prev !== v.build) {
    if (!canApplyNow(currentActivity()).ok) {
      signalDeferred(v.build);
      return "deferred";
    }
    setPendingUpdate(null);
    reloadNow();
    return "updated";
  }
  return "latest";
}

export function startLiveUpdates() {
  if (typeof window === "undefined") return () => {};

  let stopped = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  let lastServerBuild: string | null = null;
  const disarmChunk = armChunkReload(() => lastServerBuild);
  const native = isNativeApp();
  const pollMs = versionPollMs(native ? POLL_MS_NATIVE : POLL_MS_WEB, effectiveDataSaver(useAppearance.getState().dataSaverChoice, connectionHints()));

  // Retire the pre-1.42 auto-apply flags so an old pending reload can never fire.
  try {
    sessionStorage.removeItem("nexus.pendingLiveReload");
    sessionStorage.removeItem("nexus.forceLiveReload");
  } catch {
    /* ignore */
  }

  if (native) {
    void notifyCapgoAppReady();
  }

  const check = async () => {
    if (stopped) return;
    if (tabHidden() && !native) return;
    const activity = currentActivity();
    // Capgo OTA pulls are background work too — skip them mid-call.
    if (native && canApplyNow(activity).ok) void checkCapgoUpdate();
    const v = await fetchVersion();
    if (!v?.build || stopped) return;
    lastServerBuild = v.build;
    // Storage can be full or blocked (private mode) — never let the
    // version check crash on it (1.31.0 hardening).
    let prev: string | null = null;
    try {
      prev = localStorage.getItem(KEY);
      localStorage.setItem(KEY, v.build);
    } catch {
      /* storage unavailable — announce still works */
    }
    if (!prev) {
      announce(v.build);
      return;
    }
    const decision = decideUpdate({ currentBuild: prev, serverBuild: v.build, activity });
    if (decision.action === "none") return;
    announce(v.build);
    if (decision.action === "defer") {
      // Silent while busy; the busy-change watcher below surfaces the
      // notice the moment the call / upload / queue clears.
      setPendingUpdate(decision.build);
      return;
    }
    signalReady(decision.build);
  };

  // When a busy period ends and an update was deferred, surface the notice.
  let wasBusy = busyReasons(currentActivity()).length > 0;
  const offBusy = onUpdateBusyChange(() => {
    const busyNow = busyReasons(currentActivity()).length > 0;
    if (wasBusy && !busyNow) {
      const pending = pendingUpdateBuild();
      if (pending && !stopped) signalReady(pending);
    }
    wasBusy = busyNow;
  });
  let offCall: (() => void) | undefined;
  try {
    offCall = useCall.subscribe(() => {
      const busyNow = busyReasons(currentActivity()).length > 0;
      if (wasBusy && !busyNow) {
        const pending = pendingUpdateBuild();
        if (pending && !stopped) signalReady(pending);
      }
      wasBusy = busyNow;
    });
  } catch {
    /* call store optional */
  }

  /** Soft client cache reset every hour — drops link-preview / follower memo and nudges freshness. */
  const clearClientCaches = () => {
    try {
      const mark = Number(localStorage.getItem(CACHE_HOUR_KEY) || 0);
      if (Date.now() - mark < HOUR_MS) return;
      localStorage.setItem(CACHE_HOUR_KEY, String(Date.now()));
      // Drop ephemeral preview caches kept in sessionStorage by hubs
      const doomed: string[] = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const k = sessionStorage.key(i);
        if (k && /^(nexus\.(unfurl|followers|preview|cache))/i.test(k)) doomed.push(k);
      }
      for (const k of doomed) sessionStorage.removeItem(k);
    } catch {
      /* private mode */
    }
  };

  void check();
  clearClientCaches();
  timer = setInterval(() => {
    if (tabHidden()) return;
    void check();
  }, pollMs);

  // realtime: a new deploy announced by the Vercel webhook or the first client that loads it
  let debounce: ReturnType<typeof setTimeout> | null = null;
  const channel = supabase
    .channel("nexus-app-releases")
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "app_releases" }, () => {
      if (debounce) clearTimeout(debounce);
      // tiny jitter so thousands of clients don't hit /api/version in the same millisecond
      debounce = setTimeout(() => void check(), 300 + Math.random() * 2500);
    })
    .subscribe();
  const hourTimer = setInterval(() => clearClientCaches(), HOUR_MS);

  const onVis = () => {
    if (document.visibilityState === "visible") {
      // Gentle updates: returning to the tab only re-checks — it never reloads.
      void check();
      clearClientCaches();
    }
  };
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("focus", onVis);

  // Capacitor resume
  const onResume = () => void check();
  document.addEventListener("resume", onResume);

  return () => {
    stopped = true;
    if (debounce) clearTimeout(debounce);
    void supabase.removeChannel(channel);
    if (timer) clearInterval(timer);
    clearInterval(hourTimer);
    document.removeEventListener("visibilitychange", onVis);
    window.removeEventListener("focus", onVis);
    document.removeEventListener("resume", onResume);
    offBusy();
    if (offCall) offCall();
    disarmChunk();
  };
}
