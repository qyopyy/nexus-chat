"use client";

// After a drop, wait and try the live link again. The wait grows so a blip, or many people
// reconnecting at once, does not flood the server. This is not a promise the site can never go down.

import { supabase, isConfigured } from "./supabase";
import { prefs } from "./prefs";

export type LinkState = "live" | "offline" | "reconnecting";

const waitMs = (attempt: number) => Math.min(30_000, 800 * 2 ** Math.min(attempt, 5));

export function startConnectionWatch() {
  if (typeof window === "undefined" || !isConfigured) return () => {};
  let attempt = 0;
  let timer = 0;
  let stopped = false;

  const tell = (state: LinkState) => window.dispatchEvent(new CustomEvent("nexus:link", { detail: state }));

  const kick = () => {
    if (stopped || !prefs().autoReconnect) return;
    if (!navigator.onLine) {
      tell("offline");
      return;
    }
    tell("reconnecting");
    try {
      supabase.realtime.connect();
    } catch {
      /* the next wait will try again */
    }
    attempt += 1;
    timer = window.setTimeout(() => {
      if (!stopped && navigator.onLine) tell("live");
    }, 1200);
  };

  const schedule = () => {
    if (stopped || !prefs().autoReconnect) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(kick, waitMs(attempt));
  };

  const onOff = () => {
    attempt = 0;
    window.clearTimeout(timer);
    tell("offline");
  };
  const onOn = () => {
    attempt = 0;
    schedule();
  };
  window.addEventListener("offline", onOff);
  window.addEventListener("online", onOn);
  return () => {
    stopped = true;
    window.clearTimeout(timer);
    window.removeEventListener("offline", onOff);
    window.removeEventListener("online", onOn);
  };
}

/** Shared wait used by live rooms so they back off the same way. */
export const reconnectWait = waitMs;

/** Player-pressed reconnect. Live rooms listen and subscribe again. */
export function reconnectNow() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("nexus:reconnect"));
  window.dispatchEvent(new CustomEvent("nexus:link", { detail: navigator.onLine ? "reconnecting" : "offline" }));
  if (!isConfigured || !navigator.onLine) return;
  try {
    supabase.realtime.connect();
  } catch {
    /* the room retry still runs */
  }
}
