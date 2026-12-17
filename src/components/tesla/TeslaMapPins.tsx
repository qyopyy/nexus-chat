"use client";

import { useEffect, useRef, type RefObject } from "react";
import type { LMap, LeafletNS } from "@/lib/geo";
import { supabase } from "@/lib/supabase";
import type { TeslaVehicle } from "@/lib/teslaFleet";

type Mark = { remove: () => void };

/** Draws connected Tesla cars on the Wump map when location was granted. */
export function useTeslaMapPins(mapRef: RefObject<LMap | null>, LRef: RefObject<LeafletNS | null>, ready: boolean, large: boolean) {
  const marks = useRef<Mark[]>([]);

  useEffect(() => {
    if (!ready) return;
    let dead = false;
    const clear = () => {
      marks.current.forEach((mark) => mark.remove());
      marks.current = [];
    };
    const paint = async () => {
      const { data } = await supabase.auth.getSession();
      const jwt = data.session?.access_token;
      const map = mapRef.current;
      const L = LRef.current;
      if (!jwt || !map || !L || dead) return;
      const res = await fetch("/api/tesla/vehicles", { headers: { Authorization: `Bearer ${jwt}` }, cache: "no-store" });
      if (!res.ok || dead) return;
      const body = (await res.json()) as { vehicles?: TeslaVehicle[] };
      clear();
      const box = large ? 28 : 18;
      for (const car of body.vehicles || []) {
        if (car.lat == null || car.lng == null) continue;
        const label = `${car.name}${car.battery != null ? ` · ${car.battery}%` : ""}${car.rangeKm != null ? ` · ${car.rangeKm} km` : ""}${car.speedKmh != null && car.speedKmh > 0 ? ` · ${car.speedKmh} km/h` : ""}`;
        const icon = L.divIcon({
          className: "",
          iconSize: [box + 8, box + 28],
          iconAnchor: [(box + 8) / 2, box + 8],
          html: `<div style="text-align:center"><div style="width:${box + 8}px;height:${box + 8}px;border-radius:999px;background:#e11d2e;color:#fff;display:grid;place-items:center;font:800 ${large ? 16 : 12}px system-ui;border:3px solid #fff;box-shadow:0 4px 14px rgba(0,0,0,.4)">T</div><div style="margin-top:4px;background:rgba(6,10,16,.94);color:#fff;font:800 ${large ? 15 : 11}px system-ui;padding:4px 8px;border-radius:999px;border:1px solid rgba(255,255,255,.45);white-space:nowrap">${label.replace(/[&<>]/g, "")}</div></div>`,
        });
        const marker = L.marker([car.lat, car.lng], { icon }).addTo(map);
        marks.current.push(marker);
      }
    };
    void paint();
    const timer = setInterval(() => void paint(), 60_000);
    return () => {
      dead = true;
      clearInterval(timer);
      clear();
    };
  }, [ready, large, mapRef, LRef]);
}
