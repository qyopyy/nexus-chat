"use client";

/**
 * "My Wump" card for the You (profile) tab (v1.73.0): your Wump life at a
 * glance — check-ins and streak from the server, trips / photo pins /
 * parked car from this device, saved places from your account. Every
 * number comes from the same stores the map itself uses; nothing is
 * estimated or back-filled.
 */

import { useEffect, useState } from "react";
import { checkinStreaks, formatDistance, loadTrips } from "@/lib/wumpCyber";
import { myCheckins } from "@/lib/wumpLive";
import { wumpListSavedPlaces } from "@/lib/wumpPlaces";
import { loadPhotoPins } from "@/lib/wumpPhotoPins";
import { loadParked, type ParkedPin } from "@/lib/wumpParked";

export default function WumpYouCard() {
  const [checkins, setCheckins] = useState<number | null>(null);
  const [streak, setStreak] = useState(0);
  const [places, setPlaces] = useState<number | null>(null);
  const [parked, setParked] = useState<ParkedPin | null>(() => loadParked());
  const trips = loadTrips();
  const tripDistance = trips.reduce((sum, t) => sum + (t.distanceM || 0), 0);
  const photoPins = loadPhotoPins().length;
  const latestTrip = trips[0] ?? null;

  useEffect(() => {
    let dead = false;
    void myCheckins()
      .then((rows) => {
        if (dead) return;
        setCheckins(rows.length);
        setStreak(checkinStreaks(rows.map((c) => c.created_at)).current);
      })
      .catch(() => {
        if (!dead) setCheckins(0);
      });
    void wumpListSavedPlaces()
      .then((rows) => {
        if (!dead) setPlaces(rows.length);
      })
      .catch(() => {
        if (!dead) setPlaces(0);
      });
    const onParked = (e: Event) => setParked((e as CustomEvent<ParkedPin | null>).detail ?? loadParked());
    window.addEventListener("wump-parked", onParked);
    return () => {
      dead = true;
      window.removeEventListener("wump-parked", onParked);
    };
  }, []);

  const stats: { label: string; value: string }[] = [
    { label: "Check-ins", value: checkins == null ? "…" : String(checkins) },
    { label: "Day streak", value: String(streak) },
    { label: "Trips", value: String(trips.length) },
    { label: "Travelled", value: formatDistance(tripDistance) },
    { label: "Saved places", value: places == null ? "…" : String(places) },
    { label: "Photo pins", value: String(photoPins) },
  ];

  return (
    <section className="overflow-hidden rounded-2xl bg-side ring-1 ring-white/5">
      <div className="flex items-center gap-2 px-4 pt-3">
        <span className="text-sm font-extrabold tracking-tight">🗺️ My Wump</span>
        <span className="text-[10px] font-semibold text-sub">your map life, at a glance</span>
      </div>
      <div className="grid grid-cols-3 gap-2 px-4 py-3">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl bg-black/25 px-2 py-2 text-center">
            <div className="truncate text-base font-black tabular-nums">{s.value}</div>
            <div className="text-[9px] font-bold tracking-[0.14em] text-sub uppercase">{s.label}</div>
          </div>
        ))}
      </div>
      {(latestTrip || parked) && (
        <div className="space-y-1 border-t border-white/5 px-4 py-2.5 text-[11px] text-sub">
          {latestTrip && (
            <div className="truncate">
              Latest trip: <span className="font-semibold text-txt">{latestTrip.name || new Date(latestTrip.startedAt).toLocaleDateString()}</span> · {formatDistance(latestTrip.distanceM)}
            </div>
          )}
          {parked && (
            <div>
              🚗 Parked at {new Date(parked.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} — the pin is on your map until you clear it.
            </div>
          )}
        </div>
      )}
    </section>
  );
}
