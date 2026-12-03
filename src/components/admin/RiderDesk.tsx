"use client";

import { useEffect, useState } from "react";
import { useParty } from "@/lib/party";
import { RIDER_BIKES, RIDER_MAPS, RIDER_SAVE_EVENT, loadRider, loadRules, saveRider, saveRules, type RiderRules } from "@/lib/synthRider";
import { useApp } from "@/store/app";

type LiveRider = { name: string; score: number; map: string };

/** Staff tools for Synth Rider: coin rate, featured map, a grant on this account, and the live party. */
export default function RiderDesk() {
  const userId = useApp((s) => s.userId) ?? "";
  const name = useApp((s) => (s.userId ? s.profiles[s.userId]?.display_name : "") ?? "");
  const code = useParty((s) => s.code);
  const players = useParty((s) => s.players);
  const room = useParty((s) => s.room);
  const [rules, setRules] = useState<RiderRules>({ coinMultiplier: 1, featured: "night" });
  const [coins, setCoins] = useState(0);
  const [live, setLive] = useState<Record<string, LiveRider>>({});

  const pull = () => {
    setRules(loadRules());
    setCoins(loadRider(userId).coins);
  };

  useEffect(() => {
    pull();
    const onSave = () => pull();
    window.addEventListener(RIDER_SAVE_EVENT, onSave);
    return () => window.removeEventListener(RIDER_SAVE_EVENT, onSave);
  }, [userId]);

  useEffect(() => {
    if (!room) return;
    room.on("rider", (p) => {
      const id = String(p.from || "");
      if (!id) return;
      setLive((prev) => ({
        ...prev,
        [id]: {
          name: String(p.name || "Rider").slice(0, 32),
          score: Math.max(0, Math.floor(Number(p.score) || 0)),
          map: String(p.map || ""),
        },
      }));
    });
  }, [room]);

  const apply = (next: RiderRules) => {
    saveRules(next);
    setRules(next);
  };

  const grant = (amount: number) => {
    const save = loadRider(userId);
    saveRider(userId, { ...save, coins: save.coins + amount });
    setCoins(save.coins + amount);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-side p-4">
        <h3 className="font-bold">Synth Rider</h3>
        <p className="mt-1 text-sm text-sub">
          {name ? <span data-i18n-skip>{name}</span> : "This account"} has {coins.toLocaleString()} coins on this device. Wallets stay with the Nexus account on the device that earned them. The coin rate and featured map below are what this device uses the next time a ride starts.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {[1, 2, 3].map((n) => (
            <button key={n} type="button" onClick={() => apply({ ...rules, coinMultiplier: n })} className={`rounded-full px-3 py-1.5 text-xs font-bold ${rules.coinMultiplier === n ? "bg-accent text-white" : "bg-bg text-txt"}`}>
              {n}× coins
            </button>
          ))}
          <button type="button" onClick={() => grant(100)} className="rounded-full bg-bg px-3 py-1.5 text-xs font-bold">Grant 100</button>
          <button type="button" onClick={() => grant(500)} className="rounded-full bg-bg px-3 py-1.5 text-xs font-bold">Grant 500</button>
        </div>
      </div>
      <div className="rounded-xl bg-side p-4">
        <h3 className="font-bold">Maps</h3>
        <ul className="mt-2 space-y-1 text-sm">
          {RIDER_MAPS.map((map) => (
            <li key={map.id} className="flex items-center justify-between gap-2">
              <span>Level {map.level} · {map.name} · target {map.target}</span>
              <button type="button" onClick={() => apply({ ...rules, featured: map.id })} className={`rounded-full px-2 py-1 text-xs font-bold ${rules.featured === map.id ? "bg-accent text-white" : "bg-bg"}`}>
                {rules.featured === map.id ? "Featured" : "Feature"}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="rounded-xl bg-side p-4">
        <h3 className="font-bold">Bikes</h3>
        <ul className="mt-2 space-y-1 text-sm text-sub">
          {RIDER_BIKES.map((bike) => (
            <li key={bike.id}>{bike.name} · {bike.price === 0 ? "Free" : `${bike.price} coins`} · climb {bike.climb}× · pay {bike.pay}×</li>
          ))}
        </ul>
      </div>
      <div className="rounded-xl bg-side p-4">
        <h3 className="font-bold">Nexus Party</h3>
        {code ? (
          <ul className="mt-2 space-y-1 text-sm">
            <li className="font-mono tracking-widest">{code}</li>
            {players.map((p) => {
              const row = live[p.id];
              const mapName = RIDER_MAPS.find((m) => m.id === row?.map)?.name;
              return (
                <li key={p.id} className="flex justify-between gap-2">
                  <span className="truncate" data-i18n-skip>{p.name}{p.id === userId ? " · You" : ""}</span>
                  <span className="text-sub">{row ? `${row.score} · ${mapName ?? row.map}` : "In the party"}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-sub">No party on this account. Open Party from Synth Rider or the party button, then riders show up here while they play.</p>
        )}
      </div>
    </div>
  );
}
