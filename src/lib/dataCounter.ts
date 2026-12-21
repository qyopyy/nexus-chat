"use client";

/**
 * App data counter: browser-measured network usage for Nexus.
 *
 * Method: PerformanceResourceTiming entries (scripts, styles, images,
 * fetch/XHR, media) — transferSize when the browser reports it,
 * encodedBodySize as fallback. This counts each resource once (no
 * fetch-wrapper double counting). Limits, honestly: WebSocket/Realtime
 * frames and WebRTC call media are not in resource timing, cache hits
 * report ~0, and some cross-origin entries hide sizes — so this is a
 * close estimate of app traffic, not a carrier bill.
 *
 * Session bytes live in sessionStorage, today/total in localStorage.
 */

import { useEffect, useState } from "react";
import { addUsage, emptyUsage, entryBytes, parseUsage, type DataUsage } from "./dataSaver";

const KEY = "nexus.dataUsage";
const SESSION_KEY = "nexus.dataUsage.session";

let started = false;
let sessionBytes = 0;
const listeners = new Set<() => void>();

function readUsage(): DataUsage {
  try {
    return parseUsage(localStorage.getItem(KEY));
  } catch {
    return emptyUsage();
  }
}

function emit() {
  for (const fn of listeners) fn();
}

export type UsageSnapshot = DataUsage & { sessionBytes: number };

export function usageSnapshot(): UsageSnapshot {
  return { ...readUsage(), sessionBytes };
}

export function resetUsage() {
  sessionBytes = 0;
  try {
    localStorage.setItem(KEY, JSON.stringify(emptyUsage()));
    sessionStorage.setItem(SESSION_KEY, "0");
  } catch {
    /* private mode */
  }
  emit();
}

function record(bytes: number) {
  if (!bytes) return;
  sessionBytes += bytes;
  try {
    localStorage.setItem(KEY, JSON.stringify(addUsage(readUsage(), bytes)));
    sessionStorage.setItem(SESSION_KEY, String(sessionBytes));
  } catch {
    /* private mode — session count still shows */
  }
  emit();
}

/** Start counting (idempotent). Call once from the app root. */
export function startDataCounter() {
  if (started || typeof window === "undefined") return () => {};
  started = true;
  try {
    sessionBytes = Math.max(0, Number(sessionStorage.getItem(SESSION_KEY)) || 0);
  } catch {
    sessionBytes = 0;
  }
  // Resources that loaded before we started (document, first chunks).
  try {
    for (const e of performance.getEntriesByType("resource") as PerformanceResourceTiming[]) {
      record(entryBytes(e));
    }
  } catch {
    /* old browser */
  }
  let observer: PerformanceObserver | null = null;
  try {
    observer = new PerformanceObserver((list) => {
      let sum = 0;
      for (const e of list.getEntries() as PerformanceResourceTiming[]) sum += entryBytes(e);
      record(sum);
    });
    observer.observe({ type: "resource", buffered: false });
  } catch {
    observer = null;
  }
  return () => {
    observer?.disconnect();
    started = false;
  };
}

/** Live usage snapshot for Settings / indicators. */
export function useDataUsage(): UsageSnapshot {
  const [snap, setSnap] = useState<UsageSnapshot>(() => ({ ...emptyUsage(), sessionBytes: 0 }));
  useEffect(() => {
    const read = () => setSnap(usageSnapshot());
    read();
    listeners.add(read);
    const t = setInterval(read, 5000);
    return () => {
      listeners.delete(read);
      clearInterval(t);
    };
  }, []);
  return snap;
}
