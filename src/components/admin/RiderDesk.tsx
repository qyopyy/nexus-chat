"use client";

import { useEffect, useState } from "react";
import { grantBadge, listUsers, refreshBadges, revokeBadge, setRole } from "@/lib/admin";
import { setPremium } from "@/lib/adminTools";
import { useParty } from "@/lib/party";
import { grantRiderFlags, grantRiderPack } from "@/lib/riderRemote";
import { RIDER_ENGINES } from "@/lib/riderEngine";
import { RIDER_BIKES, RIDER_MAPS, RIDER_SAVE_EVENT, loadRider, loadRules, saveRider, saveRules, type RiderRules } from "@/lib/synthRider";
import { roleRank } from "@/lib/theme";
import { toast, useApp } from "@/store/app";

type LiveRider = { name: string; score: number; map: string };

/** Staff tools for Synth Rider: coin rate, featured map, a grant on this account, and the live party. */
export default function RiderDesk() {
  const userId = useApp((s) => s.userId) ?? "";
  const name = useApp((s) => (s.userId ? s.profiles[s.userId]?.display_name : "") ?? "");
  const code = useParty((s) => s.code);
  const players = useParty((s) => s.players);
  const room = useParty((s) => s.room);
  const [rules, setRules] = useState<RiderRules>({ coinMultiplier: 1, featured: "night", featuredEngine: "pulse" });
  const [coins, setCoins] = useState(0);
  const [live, setLive] = useState<Record<string, LiveRider>>({});
  const [who, setWho] = useState("");
  const [busy, setBusy] = useState(false);
  const [money, setMoney] = useState("100");
  const [elixirAmt, setElixirAmt] = useState("10");
  const [boostAmt, setBoostAmt] = useState("3");
  const [motorId, setMotorId] = useState(RIDER_ENGINES[0].id);
  const [skinId, setSkinId] = useState(RIDER_BIKES[0].id);
  const rank = roleRank(useApp((s) => (s.userId ? s.profiles[s.userId]?.site_role : null)));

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

  const account = async () => {
    const name = who.trim().replace(/^@/, "").toLowerCase();
    if (!name) return null;
    const rows = await listUsers(name);
    return rows.find((row) => row.username.toLowerCase() === name) ?? null;
  };

  const givePlan = async (days: number) => {
    setBusy(true);
    const hit = await account();
    if (!hit) toast("No account with that username", "error");
    else await setPremium(hit.id, "premium", days);
    setBusy(false);
  };

  const setCheck = async (on: boolean) => {
    setBusy(true);
    const hit = await account();
    if (!hit) {
      toast("No account with that username", "error");
      setBusy(false);
      return;
    }
    await refreshBadges();
    const badge = Object.values(useApp.getState().badges).find((b) => b.key === "verified");
    if (!badge) {
      toast("The verified badge is not in the catalog", "error");
      setBusy(false);
      return;
    }
    if (on) await grantBadge(hit.id, badge.id);
    else await revokeBadge(hit.id, badge.id);
    const err = await grantRiderFlags(hit.username, { verified: on });
    toast(err ?? (on ? "Blue check on" : "Blue check off"), err ? "error" : "success");
    setBusy(false);
  };

  const whole = (raw: string) => {
    const n = Math.floor(Number(raw.replace(/,/g, "")));
    return Number.isFinite(n) && n > 0 ? n : 0;
  };

  const givePack = async (pack: { coins?: number; elixirs?: number; premium?: boolean; motor?: string; skin?: string; xpBoost?: number }) => {
    setBusy(true);
    const hit = await account();
    if (!hit) toast("No account with that username", "error");
    else {
      const err = await grantRiderPack(hit.username, pack);
      toast(err ?? "Rider grant saved. It shows up the next time they open the game.", err ? "error" : "success");
    }
    setBusy(false);
  };

  const setPass = async (on: boolean) => {
    setBusy(true);
    const hit = await account();
    if (!hit) toast("No account with that username", "error");
    else {
      const err = await grantRiderFlags(hit.username, { pass: on });
      toast(err ?? (on ? "Rider Pass on" : "Rider Pass off"), err ? "error" : "success");
    }
    setBusy(false);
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
      {rank >= 3 && (
        <div className="rounded-xl bg-side p-4">
          <h3 className="font-bold">Free premium and blue check</h3>
          <p className="mt-1 text-sm text-sub">Founders, owners, and admins can give Nexus Premium, the Rider Pass, and the blue check to any username. Premium is the site plan. The pass and the check follow that account into Synth Rider.</p>
          <input value={who} onChange={(e) => setWho(e.target.value)} placeholder="username" className="mt-3 w-full rounded-xl bg-bg px-3 py-2 text-sm outline-none" data-i18n-skip />
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void givePlan(365)} className="rounded-full bg-accent px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40">Free Premium · 1 year</button>
            <button type="button" disabled={busy} onClick={() => void givePlan(3650)} className="rounded-full bg-bg px-3 py-1.5 text-xs font-bold disabled:opacity-40">Free lifetime</button>
            <button type="button" disabled={busy} onClick={() => void setPass(true)} className="rounded-full bg-bg px-3 py-1.5 text-xs font-bold disabled:opacity-40">Give Rider Pass</button>
            <button type="button" disabled={busy} onClick={() => void setPass(false)} className="rounded-full bg-bg px-3 py-1.5 text-xs font-bold disabled:opacity-40">Remove pass</button>
            <button type="button" disabled={busy} onClick={() => void setCheck(true)} className="rounded-full bg-[#1d9bf0] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40">Blue check</button>
            <button type="button" disabled={busy} onClick={() => void setCheck(false)} className="rounded-full bg-bg px-3 py-1.5 text-xs font-bold disabled:opacity-40">Remove check</button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {(["member", "vip", "moderator", "admin"] as const).map((role) => (
              <button
                key={role}
                type="button"
                disabled={busy}
                onClick={() => void (async () => {
                  setBusy(true);
                  const hit = await account();
                  if (!hit) toast("No account with that username", "error");
                  else {
                    const ok = await setRole(hit.id, role);
                    toast(ok ? `@${hit.username} is ${role}` : "Could not change that role", ok ? "success" : "error");
                  }
                  setBusy(false);
                })()}
                className="rounded-full bg-bg px-3 py-1.5 text-xs font-bold disabled:opacity-40"
              >
                Role · {role}
              </button>
            ))}
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            <label className="text-xs font-bold text-sub">Coins
              <input value={money} onChange={(e) => setMoney(e.target.value)} inputMode="numeric" className="mt-1 w-full rounded-xl bg-bg px-3 py-2 text-sm" />
            </label>
            <label className="text-xs font-bold text-sub">Elixirs
              <input value={elixirAmt} onChange={(e) => setElixirAmt(e.target.value)} inputMode="numeric" className="mt-1 w-full rounded-xl bg-bg px-3 py-2 text-sm" />
            </label>
            <label className="text-xs font-bold text-sub">XP boost runs
              <input value={boostAmt} onChange={(e) => setBoostAmt(e.target.value)} inputMode="numeric" className="mt-1 w-full rounded-xl bg-bg px-3 py-2 text-sm" />
            </label>
          </div>
          <p className="mt-2 text-xs text-sub">Type any whole amount. Elixirs and coins are added to that account, with no preset cap in this box.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <select value={motorId} onChange={(e) => setMotorId(e.target.value)} className="max-w-full rounded-xl bg-bg px-2 py-1.5 text-xs">
              {RIDER_ENGINES.map((engine) => <option key={engine.id} value={engine.id}>{engine.name}</option>)}
            </select>
            <select value={skinId} onChange={(e) => setSkinId(e.target.value)} className="max-w-full rounded-xl bg-bg px-2 py-1.5 text-xs">
              {RIDER_BIKES.map((bike) => <option key={bike.id} value={bike.id}>{bike.name}</option>)}
            </select>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void givePack({ coins: whole(money) })} className="rounded-full bg-accent px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40">Add coins</button>
            <button type="button" disabled={busy} onClick={() => void givePack({ elixirs: whole(elixirAmt) })} className="rounded-full bg-bg px-3 py-1.5 text-xs font-bold disabled:opacity-40">Add elixirs</button>
            <button type="button" disabled={busy} onClick={() => void givePack({ xpBoost: whole(boostAmt) })} className="rounded-full bg-bg px-3 py-1.5 text-xs font-bold disabled:opacity-40">Add XP boost</button>
            <button type="button" disabled={busy} onClick={() => void givePack({ motor: motorId })} className="rounded-full bg-bg px-3 py-1.5 text-xs font-bold disabled:opacity-40">Give motor</button>
            <button type="button" disabled={busy} onClick={() => void givePack({ skin: skinId })} className="rounded-full bg-bg px-3 py-1.5 text-xs font-bold disabled:opacity-40">Give skin</button>
            <button type="button" disabled={busy} onClick={() => void givePack({ premium: true })} className="rounded-full bg-[#ffe14a] px-3 py-1.5 text-xs font-black text-black disabled:opacity-40">Give premium pass</button>
            <button type="button" disabled={busy} onClick={() => void givePack({ premium: false })} className="rounded-full bg-bg px-3 py-1.5 text-xs font-bold disabled:opacity-40">Remove premium pass</button>
          </div>
        </div>
      )}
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
        <h3 className="font-bold">Engines</h3>
        <p className="mt-1 text-sm text-sub">Grant an engine onto this staff account on this device, or mark one as the featured engine the garage highlights.</p>
        <ul className="mt-2 space-y-1 text-sm">
          {RIDER_ENGINES.map((engine) => (
            <li key={engine.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>{engine.name} · top {engine.top} · flip {engine.flip} · boosts {engine.boosts}</span>
              <span className="flex gap-1">
                <button type="button" onClick={() => apply({ ...rules, featuredEngine: engine.id })} className={`rounded-full px-2 py-1 text-xs font-bold ${rules.featuredEngine === engine.id ? "bg-accent text-white" : "bg-bg"}`}>
                  {rules.featuredEngine === engine.id ? "Featured" : "Feature"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const save = loadRider(userId);
                    if (save.engines.includes(engine.id)) return;
                    saveRider(userId, { ...save, engines: [...save.engines, engine.id], engine: engine.id });
                    toast(`${engine.name} granted on this device`, "success");
                  }}
                  className="rounded-full bg-bg px-2 py-1 text-xs font-bold"
                >
                  Grant
                </button>
              </span>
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
