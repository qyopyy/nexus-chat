"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/store/app";
import { bumpPublishSample, subscribeBumpLive } from "@/lib/bump";
import { toPins, type FriendPin, type FriendRow } from "@/lib/mapFriends";

export type FriendsStatus = "off" | "signin" | "needshare" | "privacy" | "ok";
export type Fix = { lat: number; lng: number; accuracy: number | null; heading: number | null; speed: number | null };

const POLL_MS = 20_000;
const PUBLISH_MS = 15_000;
const RADIUS_M = 8000;

/**
 * Friends near you for Nexus Map. Uses the same Nexus Bump presence as Wump: you see friends who share their location,
 * and only if you share yours too. Quiet: no toasts, nothing runs while the page is hidden or the toggle is off.
 */
export function useMapFriends(enabled: boolean, share: boolean) {
  const userId = useApp((s) => s.userId);
  const profiles = useApp((s) => s.profiles);
  const friendships = useApp((s) => s.friendships);
  const [rows, setRows] = useState<FriendRow[]>([]);
  const [needShare, setNeedShare] = useState(false);
  const [privacyOff, setPrivacyOff] = useState(false);
  const fix = useRef<Fix | null>(null);
  const alive = useRef(true);

  const friendIds = useMemo(() => {
    const s = new Set<string>();
    for (const f of friendships) if (f.status === "accepted") s.add(f.requester_id === userId ? f.addressee_id : f.requester_id);
    return s;
  }, [friendships, userId]);

  const refresh = useCallback(async () => {
    if (!userId || !enabled || document.visibilityState === "hidden") return;
    const { data, error } = await supabase.rpc("bump_nearby", { p_radius_m: RADIUS_M });
    if (!alive.current) return;
    if (error) {
      // you only see friends once you appear on the map yourself
      if (/publish/i.test(error.message || "")) setNeedShare(true);
      return;
    }
    setNeedShare(false);
    const list = (data ?? []) as FriendRow[];
    setRows(list);
    const missing = list.map((r) => r.user_id).filter((id) => !useApp.getState().profiles[id]);
    if (missing.length) void import("@/lib/data").then((m) => m.loadProfiles(missing));
  }, [userId, enabled]);

  const publish = useCallback(async () => {
    const f = fix.current;
    if (!userId || !share || !f || document.visibilityState === "hidden") return;
    const ok = await bumpPublishSample({ lat: f.lat, lng: f.lng, accuracy: f.accuracy, heading: f.heading, speed: f.speed }, "friends", null, { geocode: false }).catch(() => false);
    if (!alive.current) return;
    setPrivacyOff(!ok);
    if (ok) void refresh();
  }, [userId, share, refresh]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (!enabled || !userId) {
      setRows([]);
      return;
    }
    void refresh();
    const t = window.setInterval(() => void refresh(), POLL_MS);
    let live: (() => void) | null = null;
    try {
      live = subscribeBumpLive({ onPresence: () => void refresh() });
    } catch {
      /* realtime unavailable: polling still works */
    }
    const vis = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", vis);
      live?.();
    };
  }, [enabled, userId, refresh]);

  useEffect(() => {
    if (!share || !userId) {
      setPrivacyOff(false);
      return;
    }
    const first = window.setTimeout(() => void publish(), 1200);
    const t = window.setInterval(() => void publish(), PUBLISH_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(t);
    };
  }, [share, userId, publish]);

  const pins: FriendPin[] = useMemo(() => (enabled && userId ? toPins(rows, { profiles, friendIds }) : []), [rows, profiles, friendIds, enabled, userId]);
  const status: FriendsStatus = !enabled ? "off" : !userId ? "signin" : privacyOff ? "privacy" : needShare && !share ? "needshare" : "ok";
  return { pins, status, signedIn: !!userId, reportFix: (f: Fix) => (fix.current = f) };
}
