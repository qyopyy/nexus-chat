"use client";

/**
 * Local diagnostics log (1.31.0): a small ring buffer of recent errors
 * kept on this device only, shown in Settings → Network → Diagnostics.
 * Entries are sanitized on the way in (no tokens, emails or message
 * contents — only error/status text ever reaches this log).
 */

import { sanitizeDiagText, type DiagEntry } from "./netCore";

const KEY = "nexus.diagLog.v1";
const MAX_ENTRIES = 50;

let entries: DiagEntry[] | null = null;
const listeners = new Set<() => void>();

function load(): DiagEntry[] {
  if (entries) return entries;
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    entries = Array.isArray(parsed)
      ? parsed
          .filter((e): e is DiagEntry => !!e && typeof e === "object" && typeof (e as DiagEntry).message === "string")
          .slice(-MAX_ENTRIES)
      : [];
  } catch {
    entries = [];
  }
  return entries;
}

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(load().slice(-MAX_ENTRIES)));
  } catch {
    // Quota or private mode: keep the in-memory copy, drop the oldest half and retry once.
    try {
      entries = load().slice(-Math.floor(MAX_ENTRIES / 2));
      localStorage.setItem(KEY, JSON.stringify(entries));
    } catch {
      /* storage unavailable — in-memory only */
    }
  }
}

export function logDiag(kind: string, message: string) {
  const list = load();
  const clean = sanitizeDiagText(message);
  if (!clean) return;
  // Collapse exact repeats so one noisy error can't flood the buffer.
  const last = list[list.length - 1];
  if (last && last.kind === kind && last.message === clean && Date.now() - last.at < 5000) return;
  list.push({ at: Date.now(), kind: sanitizeDiagText(kind, 40), message: clean });
  entries = list.slice(-MAX_ENTRIES);
  persist();
  for (const fn of listeners) fn();
}

export function diagLogSnapshot(): DiagEntry[] {
  return [...load()];
}

export function clearDiagLog() {
  entries = [];
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  for (const fn of listeners) fn();
}

export function subscribeDiagLog(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

let installed = false;

/** Capture window errors + unhandled rejections into the local log. Idempotent. */
export function installGlobalErrorLog(): () => void {
  if (installed || typeof window === "undefined") return () => {};
  installed = true;
  const onError = (ev: ErrorEvent) => {
    const msg = ev.error instanceof Error ? `${ev.error.name}: ${ev.error.message}` : String(ev.message ?? "Unknown error");
    // Chunk-load failures already self-heal via liveUpdate's reload guard.
    if (/Loading chunk|ChunkLoadError|dynamically imported module/i.test(msg)) return;
    logDiag("error", msg);
  };
  const onRejection = (ev: PromiseRejectionEvent) => {
    const r = ev.reason as { message?: string; name?: string } | string | null;
    const msg = typeof r === "string" ? r : r?.message ? `${r.name ?? "Error"}: ${r.message}` : "Unhandled promise rejection";
    if (/Loading chunk|ChunkLoadError|dynamically imported module/i.test(msg)) return;
    logDiag("unhandledrejection", msg);
  };
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  return () => {
    installed = false;
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
  };
}
