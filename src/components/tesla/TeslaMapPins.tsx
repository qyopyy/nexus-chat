"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { LMap, LeafletNS } from "@/lib/geo";
import { supabase } from "@/lib/supabase";
import { MODEL_MARK, readTeslaChoice, writeTeslaChoice, type TeslaVehicle } from "@/lib/teslaFleet";
import { headingDegrees, pinCaption, rangeRingMeters } from "@/lib/wumpTesla";

type Mark = { remove: () => void };

/** Loads the signed-in owner's cars for the Wump map. */
export function useTeslaVehicles(enabled: boolean) {
  const [vehicles, setVehicles] = useState<TeslaVehicle[]>([]);

  useEffect(() => {
    if (!enabled) return;
    let dead = false;
    const paint = async () => {
      const { data } = await supabase.auth.getSession();
      const jwt = data.session?.access_token;
      if (!jwt || dead) return;
      const res = await fetch("/api/tesla/vehicles", { headers: { Authorization: `Bearer ${jwt}` }, cache: "no-store" });
      if (!res.ok || dead) return;
      const body = (await res.json()) as { vehicles?: TeslaVehicle[] };
      setVehicles(body.vehicles || []);
    };
    void paint();
    const timer = setInterval(() => {
      if (document.visibilityState === "hidden") return;
      void paint();
    }, 60_000);
    const onVis = () => document.visibilityState === "visible" && void paint();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      dead = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [enabled]);

  return vehicles;
}

function escapePin(text: string) {
  return text.replace(/[&<>"]/g, "");
}

/** Draws connected Tesla cars on the Wump map when location was granted. */
export function useTeslaMapPins(mapRef: RefObject<LMap | null>, LRef: RefObject<LeafletNS | null>, ready: boolean, large: boolean, vehicles: TeslaVehicle[], selectedId = "") {
  const marks = useRef<Mark[]>([]);

  useEffect(() => {
    const clear = () => {
      marks.current.forEach((mark) => mark.remove());
      marks.current = [];
    };
    if (!ready) {
      clear();
      return;
    }
    const map = mapRef.current;
    const L = LRef.current;
    if (!map || !L) return;
    clear();
    const box = large ? 28 : 18;
    for (const car of vehicles) {
      if (car.lat == null || car.lng == null) continue;
      const radius = rangeRingMeters(car.rangeKm);
      if (radius != null) {
        const ring = L.circle([car.lat, car.lng], {
          radius,
          color: "#e11d2e",
          weight: large ? 2 : 1,
          fillColor: "#e11d2e",
          fillOpacity: 0.06,
          interactive: false,
        }).addTo(map);
        marks.current.push(ring);
      }
      const heading = headingDegrees(car.heading);
      const arrow = heading == null ? "" : `<div style="position:absolute;left:50%;top:-6px;width:0;height:0;margin-left:-6px;border-left:6px solid transparent;border-right:6px solid transparent;border-bottom:10px solid #fff;transform:rotate(${heading}deg);transform-origin:50% 18px"></div>`;
      const icon = L.divIcon({
        className: "",
        iconSize: [box + 8, box + 36],
        iconAnchor: [(box + 8) / 2, box + 8],
        html: `<div style="position:relative;text-align:center">${arrow}<div style="width:${box + 8}px;height:${box + 8}px;border-radius:999px;background:#e11d2e;color:#fff;display:grid;place-items:center;font:800 ${large ? 16 : 12}px system-ui;border:3px solid ${car.id === selectedId ? "#f0b232" : "#fff"};box-shadow:0 4px 14px rgba(0,0,0,.4)">${escapePin(MODEL_MARK[car.model] || "T")}</div><div style="margin-top:4px;background:rgba(6,10,16,.94);color:#fff;font:800 ${large ? 15 : 11}px system-ui;padding:4px 8px;border-radius:999px;border:1px solid rgba(255,255,255,.45);white-space:nowrap">${escapePin(pinCaption(car))}</div></div>`,
      });
      const marker = L.marker([car.lat, car.lng], { icon, zIndexOffset: car.id === selectedId ? 500 : 400 }).addTo(map);
      marker.on?.("click", () => {
        writeTeslaChoice(readTeslaChoice().type, car.id);
        window.location.assign("/tesla");
      });
      marks.current.push(marker);
    }
    return () => {
      marks.current.forEach((mark) => mark.remove());
      marks.current = [];
    };
  }, [ready, large, mapRef, LRef, vehicles, selectedId]);
}
