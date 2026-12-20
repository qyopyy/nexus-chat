"use client";

import { useEffect, useRef } from "react";
import { useApp } from "@/store/app";
import { setAppearance, useAppearance } from "@/store/appearance";
import { supabase } from "@/lib/supabase";
import { WINTER_SEASON, resolveAppearance } from "@/lib/winter";
import { appearanceForServer, mergeServerAppearance } from "@/lib/profileStyle";
import type { Appearance } from "@/lib/theme";

/**
 * Real + realtime theme sync: appearance lives on the profile row
 * (profiles.appearance), so a theme/FX change on one device applies on
 * every other signed-in device via the existing profiles realtime
 * subscription. Until the migration is applied, writes fail silently
 * and localStorage keeps working exactly as before.
 */
export default function AppearanceSync() {
  const userId = useApp((s) => s.userId);
  const serverAppearance = useApp((s) => (s.userId ? s.profiles[s.userId]?.appearance : undefined));
  const profileLoaded = useApp((s) => !!(s.userId && s.profiles[s.userId]));
  const lastSynced = useRef<string>("");
  const pushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Server → local (login, and realtime updates from other devices).
  useEffect(() => {
    if (!userId || !serverAppearance) return;
    const local = useAppearance.getState();
    const merged = mergeServerAppearance(local, serverAppearance as Partial<Appearance>, WINTER_SEASON);
    if (!merged) return;
    const next = resolveAppearance({ ...local, ...merged });
    const json = JSON.stringify(appearanceForServer(next as unknown as Record<string, unknown>));
    if (json === JSON.stringify(appearanceForServer(local as unknown as Record<string, unknown>))) {
      lastSynced.current = json;
      return;
    }
    lastSynced.current = json; // mark before applying so we don't echo it back
    setAppearance(next, { fromSync: true });
  }, [userId, serverAppearance]);

  // First sync: server has nothing yet but this device made an explicit
  // choice → seed the server copy so other devices pick it up.
  useEffect(() => {
    if (!userId || !profileLoaded || serverAppearance) return;
    const local = useAppearance.getState();
    if (local.themeChoiceSeason !== WINTER_SEASON) return;
    const payload = appearanceForServer(local as unknown as Record<string, unknown>);
    lastSynced.current = JSON.stringify(payload);
    void supabase.from("profiles").update({ appearance: payload }).eq("id", userId).then(({ error }) => {
      if (error) lastSynced.current = "";
    });
  }, [userId, profileLoaded, serverAppearance]);

  // Local → server (debounced, quiet on missing column).
  useEffect(() => {
    if (!userId) return;
    const unsub = useAppearance.subscribe((state) => {
      const payload = appearanceForServer(state as unknown as Record<string, unknown>);
      const json = JSON.stringify(payload);
      if (json === lastSynced.current) return;
      if (pushTimer.current) clearTimeout(pushTimer.current);
      pushTimer.current = setTimeout(() => {
        lastSynced.current = json;
        void supabase
          .from("profiles")
          .update({ appearance: payload })
          .eq("id", userId)
          .then(({ error }) => {
            // Column not migrated yet → localStorage-only, retry next change.
            if (error) lastSynced.current = "";
          });
      }, 600);
    });
    return () => {
      unsub();
      if (pushTimer.current) clearTimeout(pushTimer.current);
    };
  }, [userId]);

  return null;
}
