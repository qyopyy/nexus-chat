"use client";

import { PERF_AUTO_KEY, PERF_KEY, parseMode, type PerfMode } from "./perf";

const EVT = "nx-perf";
const AUTO_TTL = 3 * 24 * 3600 * 1000;

function read(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function write(k: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {}
}

export function getPerfMode(): PerfMode {
  return parseMode(read(PERF_KEY));
}

export function setPerfMode(m: PerfMode) {
  write(PERF_KEY, m === "auto" ? null : m);
  if (m === "auto") write(PERF_AUTO_KEY, null); // forget the old measurement and look again
  window.dispatchEvent(new Event(EVT));
}

/** the page measured itself as slow within the last few days */
export function measuredLite(): boolean {
  const v = read(PERF_AUTO_KEY);
  if (!v || !v.startsWith("lite:")) return false;
  return Date.now() - Number(v.slice(5)) < AUTO_TTL;
}
export function rememberLite() {
  write(PERF_AUTO_KEY, "lite:" + Date.now());
  window.dispatchEvent(new Event(EVT));
}

export function isLiteNow(): boolean {
  return typeof document !== "undefined" && document.documentElement.dataset.perf === "lite";
}

export function onPerfChange(fn: () => void): () => void {
  window.addEventListener(EVT, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(EVT, fn);
    window.removeEventListener("storage", fn);
  };
}
