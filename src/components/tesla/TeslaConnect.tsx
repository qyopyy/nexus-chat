"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { toast } from "@/store/app";
import type { TeslaVehicle } from "@/lib/teslaFleet";

async function authHeader() {
  const { data } = await supabase.auth.getSession();
  const jwt = data.session?.access_token;
  if (!jwt) throw new Error("Sign in first.");
  return { Authorization: `Bearer ${jwt}` };
}

function line(car: TeslaVehicle) {
  if (car.state === "asleep") return "Asleep";
  if (car.state === "offline") return "Offline";
  const bits = [
    car.battery != null ? `${car.battery}%` : null,
    car.usableBattery != null && car.usableBattery !== car.battery ? `usable ${car.usableBattery}%` : null,
    car.rangeKm != null ? `${car.rangeKm.toLocaleString("en-US")} km` : null,
    car.performance === "Acceleration Boost" ? "Speed boost" : car.performance,
    car.charging,
  ].filter(Boolean);
  return bits.join(" · ") || "Online";
}

export default function TeslaConnect() {
  const [ready, setReady] = useState(false);
  const [connected, setConnected] = useState(false);
  const [location, setLocation] = useState(true);
  const [vehicles, setVehicles] = useState<TeslaVehicle[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    try {
      const headers = await authHeader();
      const res = await fetch("/api/tesla/vehicles", { headers, cache: "no-store" });
      const body = (await res.json()) as { connected?: boolean; location?: boolean; vehicles?: TeslaVehicle[]; error?: string; code?: string };
      if (res.status === 503 || body.code === "config") {
        setNote("Tesla isn't configured on this server yet.");
        setConnected(false);
        setVehicles([]);
        return;
      }
      if (res.status === 401 && body.code === "revoked") {
        setNote(body.error || "Tesla access expired. Connect again.");
        setConnected(false);
        setVehicles([]);
        return;
      }
      if (!res.ok) {
        setNote(body.error || "Couldn't load your cars.");
        return;
      }
      setNote("");
      setConnected(!!body.connected);
      setLocation(body.location !== false);
      setVehicles(body.vehicles || []);
    } catch (error) {
      setNote(error instanceof Error ? error.message : "Couldn't load your cars.");
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function connect() {
    setBusy(true);
    try {
      const headers = await authHeader();
      const res = await fetch("/api/tesla/connect", { method: "POST", headers });
      const body = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !body.url) {
        toast(body.error || "Couldn't open Tesla", "error");
        setBusy(false);
        return;
      }
      window.location.href = body.url;
    } catch (error) {
      toast(error instanceof Error ? error.message : "Couldn't open Tesla", "error");
      setBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true);
    try {
      const headers = await authHeader();
      const res = await fetch("/api/tesla/disconnect", { method: "POST", headers });
      if (!res.ok) {
        const body = (await res.json()) as { error?: string };
        toast(body.error || "Couldn't disconnect Tesla", "error");
        return;
      }
      setConnected(false);
      setVehicles([]);
      toast("Tesla disconnected", "success");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 overflow-hidden rounded-2xl bg-side ring-1 ring-line">
      <div className="flex items-center gap-3 p-4" style={{ background: "linear-gradient(135deg,#e82127aa,transparent)" }}>
        <div className="grid size-11 place-items-center rounded-2xl bg-black text-lg font-black text-white">T</div>
        <div className="min-w-0 flex-1">
          <div className="text-lg font-bold">Tesla</div>
          <div className="text-sm text-sub">{connected ? `${vehicles.length} car${vehicles.length === 1 ? "" : "s"}` : "Battery, charging, and the car on the Wump map."}</div>
        </div>
      </div>
      <div className="space-y-3 p-4 pt-2">
        {!ready ? (
          <div className="h-14 animate-pulse rounded-full bg-hover" />
        ) : !connected ? (
          <button type="button" disabled={busy} onClick={() => void connect()} className="min-h-14 w-full rounded-full bg-white py-3 font-bold text-black disabled:opacity-60">
            {busy ? "Opening Tesla…" : "Connect Tesla"}
          </button>
        ) : (
          <>
            <ul className="space-y-2">
              {vehicles.length === 0 ? <li className="text-sm text-sub">No cars on this Tesla account.</li> : null}
              {vehicles.map((car) => (
                <li key={car.id} className="flex min-h-14 items-center gap-3 rounded-2xl bg-black/25 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-bold">{car.name}</div>
                    <div className="text-sm text-sub">{line(car)}{car.lat != null ? " · On the map" : ""}</div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <a href="/tesla" className="grid min-h-14 place-items-center rounded-full bg-white px-5 font-bold text-black">Open car screen</a>
              <button type="button" onClick={() => void load()} className="min-h-14 rounded-full bg-hover px-5 font-semibold">Refresh</button>
              <button type="button" disabled={busy} onClick={() => void disconnect()} className="min-h-14 rounded-full px-5 font-semibold text-dnd">Disconnect</button>
            </div>
            {!location ? (
              <button type="button" disabled={busy} onClick={() => void connect()} className="min-h-14 w-full rounded-full bg-hover px-5 font-semibold">
                Location wasn't granted. Connect again for the map.
              </button>
            ) : null}
          </>
        )}
        {note ? <p className="text-sm text-sub">{note}</p> : null}
        <p className="text-sm text-sub">Nexus asks to read vehicle data and location. It does not send commands, and a sleeping car is left asleep.</p>
      </div>
    </div>
  );
}
