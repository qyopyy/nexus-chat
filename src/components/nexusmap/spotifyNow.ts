"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { keepPlayerError, spState, SpError, type SpFail, type SpState } from "@/lib/spotifyPlayer";
import { useSpotifyUser } from "@/lib/spotifyUser";

type Store = { state: SpState | null; err: SpFail | null; errText: string | null; at: number };
export const useNow = create<Store>(() => ({ state: null, err: null, errText: null, at: 0 }));

let busy = false;

export async function refreshNow() {
  if (busy || !useSpotifyUser.getState().connected) return;
  busy = true;
  try {
    const s = await spState();
    const notice = keepPlayerError(useNow.getState(), s);
    useNow.setState({ state: s, err: notice.err, errText: notice.errText, at: Date.now() });
  } catch (e) {
    if (e instanceof SpError) useNow.setState({ err: e.kind, errText: e.message });
  } finally {
    busy = false;
  }
}

/** Runs a player command, then re-reads what's playing. Errors land in the store so the UI can offer the right fix. */
export async function act(fn: () => Promise<unknown>) {
  try {
    await fn();
    useNow.setState({ err: null, errText: null });
  } catch (e) {
    if (e instanceof SpError) useNow.setState({ err: e.kind, errText: e.message });
    else useNow.setState({ err: "other", errText: "Spotify couldn't do that. Try again." });
  }
  window.setTimeout(() => void refreshNow(), 450);
}

/** Keeps the shared "now playing" fresh while something on screen needs it (every 5 s open, every 12 s in the background chip). */
export function useSpotifyNow(fast: boolean, on = true) {
  const connected = useSpotifyUser((s) => s.connected);
  useEffect(() => {
    if (!on || !connected) return;
    void refreshNow();
    const ms = fast ? 5000 : 12_000;
    const timer = window.setInterval(() => document.visibilityState === "visible" && void refreshNow(), ms);
    return () => window.clearInterval(timer);
  }, [fast, on, connected]);
  return useNow();
}
