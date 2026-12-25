"use client";

import { create } from "zustand";
import { loadJSON, saveJSON } from "@/lib/utils";

// Per-device chat preferences (pinned / muted chats).

type Prefs = { pinned: string[]; muted: string[]; archived: string[]; locked: string[] };
const KEY = "nexus.chatprefs";
const EMPTY: Prefs = { pinned: [], muted: [], archived: [], locked: [] };

function readPrefs(): Prefs {
  if (typeof window === "undefined") return EMPTY;
  const saved = loadJSON<Partial<Prefs>>(KEY, EMPTY);
  return { pinned: saved.pinned ?? [], muted: saved.muted ?? [], archived: saved.archived ?? [], locked: saved.locked ?? [] };
}

export const usePrefs = create<Prefs>(readPrefs);

function persist() {
  saveJSON(KEY, usePrefs.getState());
}

export function togglePin(id: string) {
  usePrefs.setState((s) => ({ pinned: s.pinned.includes(id) ? s.pinned.filter((x) => x !== id) : [id, ...s.pinned].slice(0, 10) }));
  persist();
}

export function toggleMute(id: string) {
  const on = !usePrefs.getState().muted.includes(id);
  usePrefs.setState((s) => ({ muted: on ? [...s.muted, id] : s.muted.filter((x) => x !== id) }));
  persist();
  // muted chats also stop phone/browser push notifications
  void import("@/lib/push").then((m) => m.syncMute(id, on)).catch(() => {});
}

export function toggleArchive(id: string) {
  usePrefs.setState((s) => {
    const archived = s.archived ?? [];
    return { archived: archived.includes(id) ? archived.filter((x) => x !== id) : [id, ...archived] };
  });
  persist();
}

/** Chat Lock (1.93.0): clear every locked chat (Settings → Chat, with PIN removal). */
export function clearAllLocks() {
  usePrefs.setState({ locked: [] });
  persist();
}

/** Chat Lock (1.93.0): hide a chat from the list behind the device PIN. */
export function toggleLock(id: string) {
  usePrefs.setState((s) => {
    const locked = s.locked ?? [];
    return { locked: locked.includes(id) ? locked.filter((x) => x !== id) : [id, ...locked] };
  });
  persist();
}

export function isMuted(id: string) {
  return usePrefs.getState().muted.includes(id);
}
