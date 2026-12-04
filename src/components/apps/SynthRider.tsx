"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import Avatar from "@/components/ui/Avatar";
import { VerifiedCheck } from "@/components/ui/NameTag";
import { useParty } from "@/lib/party";
import { loadRiderRemote, markRiderPass, markRiderPremium } from "@/lib/riderRemote";
import {
  PASS_PRICE,
  PREMIUM_PASS_PRICE,
  RIDER_BIKES, RIDER_PAINTS, profileLevel, buyBoost,
  RIDER_MAPS,
  RIDER_QUESTS,
  RIDER_SAVE_EVENT,
  applyRiderGrant,
  bikeById,
  buyBike,
  buyPass,
  buyPremiumPass,
  claimQuest,
  drinkElixir,
  finishRun,
  freshSave,
  hasPass,
  hasPremium,
  loadRider,
  loadRules,
  mapById,
  mapOpen,
  passLevel,
  questDone,
  saveRider,
  type RiderSave,
} from "@/lib/synthRider";
import { toast, useApp } from "@/store/app";
import RiderTrack from "./RiderTrack";
import { RIDER_ENGINES, buyEngine, claimMotor, engineById } from "@/lib/riderEngine";
import { RIDER_THEMES, backgroundFileOk, loadBackground, saveBackground, themeById } from "@/lib/riderLook";
import RiderMenu, { RiderNav, type RiderDesk } from "./RiderMenu";

const LEGACY_BEST = "nx.synth-rider-best";

async function fitBackground(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const max = 1280;
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bmp.width * scale));
  canvas.height = Math.max(1, Math.round(bmp.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const png = file.type === "image/png" || file.name.toLowerCase().endsWith(".png");
  return canvas.toDataURL(png ? "image/png" : "image/jpeg", 0.82);
}

type Ghost = { y: number; color: string; name: string; score: number; at: number; verified: boolean };
type BikeFilter = "all" | "owned" | "shop" | "pass";

/** Synthwave rider: ten maps, fifty extra bikes, a pass, and Nexus Party ghosts. */
export default function SynthRider({ onBack, standalone = false }: { onBack: () => void; standalone?: boolean }) {
  const userId = useApp((s) => s.userId) ?? "";
  const profile = useApp((s) => (s.userId ? s.profiles[s.userId] : undefined));
  const room = useParty((s) => s.room);
  const code = useParty((s) => s.code);
  const partyCount = useParty((s) => s.players.length);
  const setPartyOpen = useParty((s) => s.setOpen);
  const [save, setSave] = useState<RiderSave>(() => freshSave());
  const [phase, setPhase] = useState<"garage" | "ride">("garage");
  const [score, setScore] = useState(0);
  const [over, setOver] = useState(false);
  const [hint, setHint] = useState(true);
  const [runId, setRunId] = useState(0);
  const [earned, setEarned] = useState(0);
  const [clearedNow, setClearedNow] = useState(false);
  const [bikeQuery, setBikeQuery] = useState("");
  const [bikeFilter, setBikeFilter] = useState<BikeFilter>("all");
  const [desk, setDesk] = useState<RiderDesk>("arcade");
  const [tune, setTune] = useState(false);
  const [background, setBackground] = useState<string | null>(null);
  const saveRef = useRef(save);
  const userRef = useRef(userId);
  const roomRef = useRef(room);
  const nameRef = useRef(profile?.display_name || "Rider");
  const settled = useRef(true);
  const live = useRef(0);
  const ghosts = useRef(new Map<string, Ghost>());
  saveRef.current = save;
  userRef.current = userId;
  roomRef.current = room;
  nameRef.current = profile?.display_name || "Rider";

  const pull = () => {
    const loaded = loadRider(userRef.current);
    const legacy = Number(localStorage.getItem(LEGACY_BEST) || 0) || 0;
    if (legacy > loaded.best) {
      loaded.best = legacy;
      saveRider(userRef.current, loaded);
    }
    saveRef.current = loaded;
    setSave(loaded);
  };

  useEffect(() => {
    pull();
    setBackground(loadBackground(userId));
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    let cancel = false;
    void loadRiderRemote().then((remote) => {
      if (cancel || !remote) return;
      const cur = loadRider(userId);
      const badges = useApp.getState().badges;
      const owned = useApp.getState().userBadges[userId] ?? [];
      const siteCheck = owned.some((id) => badges[id]?.key === "verified");
      const next = applyRiderGrant(
        { ...cur, verified: remote.verified || siteCheck },
        remote,
      );
      saveRider(userId, next);
    });
    return () => {
      cancel = true;
    };
  }, [userId]);

  useEffect(() => {
    const onSave = () => {
      if (phase === "garage") pull();
    };
    window.addEventListener(RIDER_SAVE_EVENT, onSave);
    return () => window.removeEventListener(RIDER_SAVE_EVENT, onSave);
  }, [phase, userId]);

  useEffect(() => {
    if (!room) return;
    room.on("rider", (p) => {
      const id = String(p.from || "");
      if (!id) return;
      ghosts.current.set(id, {
        y: Math.max(0, Math.min(1, Number(p.y) || 0.5)),
        color: String(p.color || "#ffffff"),
        name: String(p.name || "Rider").slice(0, 24),
        score: Math.max(0, Math.floor(Number(p.score) || 0)),
        at: performance.now(),
        verified: p.verified === true,
      });
    });
  }, [room]);

  const bank = (points: number) => {
    if (settled.current) return;
    settled.current = true;
    const disk = loadRider(userRef.current);
    const cur = { ...disk, map: saveRef.current.map, bike: saveRef.current.bike };
    const map = mapById(cur.map);
    const bike = bikeById(cur.bike);
    const next = finishRun(cur, map, bike, Math.floor(points), loadRules());
    saveRef.current = next;
    saveRider(userRef.current, next);
    setSave(next);
    setEarned(next.coins - cur.coins);
    setClearedNow(!cur.cleared.includes(map.id) && next.cleared.includes(map.id));
  };

  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (phase !== "ride") return;
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const map = mapById(saveRef.current.map);
    const bike = bikeById(saveRef.current.bike);
    settled.current = false;
    let W = 1;
    let H = 1;
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      W = cv.clientWidth || 1;
      H = cv.clientHeight || 1;
      cv.width = Math.floor(W * dpr);
      cv.height = Math.floor(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(cv);

    const bikeX = () => W * 0.28;
    const pathY = (world: number) => H * 0.58 + Math.sin(world * map.freq) * H * map.amp + Math.sin(world * map.freq * 0.35 + 1.3) * H * map.amp * 0.55;
    let dist = 0;
    let y = pathY(0);
    let vy = 0;
    let hold = false;
    let run = true;
    let crashed = false;
    let off = 0;
    let points = 0;
    let shown = 0;
    let sent = 0;
    let pop: { x: number; y: number; life: number; text: string } | null = null;
    let gates: { at: number; taken: boolean }[] = [];
    let nextGate = 420;
    const stars = Array.from({ length: 48 }, () => ({ x: Math.random(), y: Math.random() * 0.55, s: Math.random() * 1.6 + 0.4 }));

    const drawBike = (color: string, scale = 1) => {
      ctx.save();
      ctx.scale(scale, scale);
      ctx.strokeStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 12;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(-16, 8, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(14, 8, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-16, 8);
      ctx.lineTo(0, -6);
      ctx.lineTo(16, 6);
      ctx.lineTo(4, 8);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(2, -10, 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    };

    const crash = () => {
      if (crashed) return;
      crashed = true;
      run = false;
      live.current = points;
      bank(points);
      setScore(Math.floor(points));
      setOver(true);
    };

    const pointer = (down: boolean) => {
      hold = down;
      if (down) setHint(false);
    };
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest("button")) return;
      cv.setPointerCapture(e.pointerId);
      pointer(true);
    };
    const up = () => pointer(false);
    cv.addEventListener("pointerdown", down);
    cv.addEventListener("pointerup", up);
    cv.addEventListener("pointercancel", up);
    const key = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.code === "ArrowUp") {
        e.preventDefault();
        pointer(e.type === "keydown");
      }
    };
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);

    let last = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      if (run) {
        const speed = map.speed + Math.min(220, points * 4);
        dist += speed * dt;
        vy += (hold ? -1500 * bike.climb : 1100) * dt;
        vy *= 0.985;
        y += vy * dt;
        y = Math.max(36, Math.min(H - 28, y));
        while (nextGate < dist + W + 80) {
          gates.push({ at: nextGate, taken: false });
          nextGate += 380 + Math.random() * 160;
        }
        gates = gates.filter((g) => g.at > dist - 80);
        const line = pathY(dist);
        const gap = Math.abs(y - line);
        if (gap < map.slack) {
          off = 0;
          points += dt * 6;
        } else {
          off += dt;
          if (off > 0.42) crash();
        }
        for (const g of gates) {
          if (!g.taken && g.at <= dist) {
            g.taken = true;
            if (gap < map.slack + 8) {
              points += 1;
              pop = { x: bikeX(), y: y - 28, life: 0.7, text: "+1" };
            }
          }
        }
        live.current = points;
        if (Math.floor(points) !== shown) {
          shown = Math.floor(points);
          setScore(shown);
        }
        if (now - sent > 120) {
          sent = now;
          roomRef.current?.send("rider", { y: H ? y / H : 0.5, color: bike.color, name: nameRef.current, score: shown, map: map.id, verified: saveRef.current.verified });
        }
        if (pop) {
          pop.life -= dt;
          pop.y -= 30 * dt;
          if (pop.life <= 0) pop = null;
        }
      }

      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, map.sky[0]);
      sky.addColorStop(0.45, map.sky[1]);
      sky.addColorStop(0.72, map.sky[2]);
      sky.addColorStop(1, map.sky[0]);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = map.sun;
      ctx.beginPath();
      ctx.arc(W * 0.72, H * 0.62, Math.min(W, H) * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.75)";
      for (const s of stars) ctx.fillRect(s.x * W, s.y * H, s.s, s.s);

      ctx.save();
      ctx.strokeStyle = "rgba(120,220,255,.25)";
      ctx.lineWidth = 1;
      const horizon = H * 0.62;
      for (let i = 0; i < 8; i++) {
        const gy = horizon + (i / 8) * (H - horizon);
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(W, gy);
        ctx.stroke();
      }
      ctx.restore();

      ctx.beginPath();
      for (let x = 0; x <= W; x += 8) {
        const py = pathY(dist + (x - bikeX()));
        if (x === 0) ctx.moveTo(x, py);
        else ctx.lineTo(x, py);
      }
      ctx.strokeStyle = map.line;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 16;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 4;
      ctx.shadowColor = map.line;
      ctx.shadowBlur = 16;
      ctx.stroke();
      ctx.shadowBlur = 0;

      for (const g of gates) {
        const sx = bikeX() + (g.at - dist);
        if (sx < -20 || sx > W + 20) continue;
        const gy = pathY(g.at);
        ctx.strokeStyle = g.taken ? "rgba(124,255,107,.35)" : "#7cff6b";
        ctx.lineWidth = 3;
        ctx.strokeRect(sx - 10, gy - 26, 20, 52);
      }

      const nowMs = performance.now();
      let ghostN = 0;
      for (const [id, ghost] of ghosts.current) {
        if (nowMs - ghost.at > 2000) {
          ghosts.current.delete(id);
          continue;
        }
        ctx.save();
        ctx.translate(bikeX() - 56 - ghostN * 36, ghost.y * H);
        ctx.globalAlpha = 0.85;
        drawBike(ghost.color, 0.8);
        ctx.globalAlpha = 1;
        ctx.fillStyle = "#fff";
        ctx.font = "600 11px ui-sans-serif, system-ui";
        ctx.fillText(ghost.name, ghost.verified ? -8 : -18, -28);
        if (ghost.verified) {
          ctx.fillStyle = "#1d9bf0";
          ctx.beginPath();
          ctx.arc(-16, -32, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(-18, -32);
          ctx.lineTo(-16, -30);
          ctx.lineTo(-13, -34);
          ctx.stroke();
        }
        ctx.restore();
        ghostN += 1;
      }

      ctx.save();
      ctx.translate(bikeX(), y);
      drawBike(bike.color);
      ctx.restore();
      ctx.shadowBlur = 0;

      if (pop && pop.life > 0) {
        ctx.globalAlpha = Math.max(0, pop.life);
        ctx.fillStyle = bike.color;
        ctx.font = "700 18px ui-sans-serif, system-ui";
        ctx.fillText(pop.text, pop.x + 16, pop.y);
        ctx.globalAlpha = 1;
      }

      if (crashed) {
        ctx.fillStyle = "rgba(0,0,0,.45)";
        ctx.fillRect(0, 0, W, H);
      }
      if (run) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      run = false;
      cancelAnimationFrame(raf);
      if (!settled.current) bank(live.current);
      ro.disconnect();
      cv.removeEventListener("pointerdown", down);
      cv.removeEventListener("pointerup", up);
      cv.removeEventListener("pointercancel", up);
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
    };
  }, [phase, runId]);

  const map = mapById(save.map);
  const bike = bikeById(save.bike);
  const paintColor = RIDER_PAINTS.find(p => p.id === save.paint)?.color || bike.color;
  const display = profile?.display_name || "Rider";

  const play = () => {
    if (!mapOpen(save, map) || !save.bikes.includes(bike.id)) return;
    settled.current = false;
    setScore(0);
    setOver(false);
    setHint(true);
    setEarned(0);
    setClearedNow(false);
    setRunId((n) => n + 1);
    setPhase("ride");
  };

  if (phase === "garage") {
    return (
      <div className="mx-auto flex h-full min-h-0 w-full max-w-[430px] flex-1 flex-col bg-[#071433] text-white">
        {desk === "arcade" && !tune ? (
          <RiderMenu
            name={display}
            verified={save.verified}
            level={profileLevel(save.profileXp)}
            coins={save.coins}
            multiplier={loadRules().coinMultiplier}
            elixirs={save.elixirs}
            best={save.best}
            runs={save.runs}
            bikeColor={paintColor}
            onPlay={play}
            onPlus={() => setDesk("quests")}
            onTune={() => setTune(true)}
            onGift={() => setDesk("quests")}
          />
        ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => { setTune(false); setDesk("arcade"); }} className="grid size-10 place-items-center rounded-full bg-white/10" aria-label="Back to arcade">
              <ArrowLeft className="size-5" />
            </button>
            <h2 className="text-lg font-black">{tune ? "Settings" : desk === "motors" ? "Motors" : desk === "shop" ? "Shop" : desk === "cards" ? "Skins" : "Quests"}</h2>
            {!standalone && (
              <button type="button" onClick={onBack} className="ml-auto text-xs font-bold text-white/70">Apps</button>
            )}
          </div>

          <section className="flex items-center gap-3 rounded-2xl bg-white/10 p-3">
            <Avatar userId={userId || null} name={display} color={profile?.avatar_color} url={profile?.avatar_url} size={52} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1 truncate font-bold" data-i18n-skip>
                {display}
                {save.verified && <VerifiedCheck size={16} />}
              </div>
              <div className="text-sm">Rider level {profileLevel(save.profileXp)} · {save.profileXp % 150}/150 XP</div>
              {profile?.username && <div className="truncate text-xs text-white/55" data-i18n-skip>@{profile.username}</div>}
              <div className="mt-1 text-sm text-white/80">{save.coins.toLocaleString()} coins · best {save.best} · {save.cleared.length}/{RIDER_MAPS.length} levels · pass {passLevel(save.passXp)}</div>
            </div>
          </section>

          {desk === "cards" && <section>
            <h3 className="mb-2 text-sm font-bold">Bike paint</h3>
            <div className="flex flex-wrap gap-2">{RIDER_PAINTS.map(paint => <button key={paint.id}
              disabled={profileLevel(save.profileXp) < paint.level} aria-pressed={save.paint === paint.id}
              onClick={() => saveRider(userId, { ...save, paint: paint.id })}
              className="rounded-full border px-3 py-2 text-xs aria-pressed:bg-white/20 disabled:opacity-40"
              style={{ borderColor: paint.color || bike.color }}>{paint.name}{profileLevel(save.profileXp) < paint.level && ` · Lv ${paint.level}`}</button>)}</div>
          </section>}
          {desk === "shop" && <button className="rounded-xl bg-white/10 p-3 text-left disabled:opacity-50" disabled={save.coins < 100}
            onClick={() => { const next = buyBoost(loadRider(userId)); if (next) saveRider(userId, next); }}>
            Buy 3 double-XP runs · 100 coins <small>({save.xpBoost} runs remaining)</small>
          </button>}
          <section className={desk === "motors" ? "max-h-[70vh] overflow-y-auto" : "hidden"}>
            <h3 className="mb-2 text-xs font-bold tracking-widest text-white/50 uppercase">Motors · {save.engines.length}/{RIDER_ENGINES.length}</h3>
            <div className="grid gap-2">
              {RIDER_ENGINES.map((item) => {
                const owned = save.engines.includes(item.id);
                const selected = save.engine === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (!owned) {
                        const deal = item.gate
                          ? claimMotor({ engines: save.engines, engine: save.engine }, item, hasPass(save), hasPremium(save))
                          : buyEngine(save, item);
                        if (!deal) return;
                        const next = { ...save, ...deal };
                        saveRef.current = next;
                        setSave(next);
                        saveRider(userId, next);
                        return;
                      }
                      const next = { ...save, engine: item.id };
                      saveRef.current = next;
                      setSave(next);
                      saveRider(userId, next);
                    }}
                    className={`rounded-2xl px-3 py-3 text-left ${selected ? "bg-white text-black" : "bg-white/10"}`}
                  >
                    <span className="block text-sm font-bold">{item.name}</span>
                    <span className={`block text-xs ${selected ? "text-black/60" : "text-white/55"}`}>
                        {owned ? `Top ${item.top} · flip ${item.flip} · boosts ${item.boosts}${loadRules().featuredEngine === item.id ? " · featured" : ""}` : item.gate === "premium" ? "Premium pass" : item.gate === "pass" ? "Rider Pass" : item.price > save.coins ? `Need ${item.price.toLocaleString()} coins` : `Buy for ${item.price.toLocaleString()} coins`}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className={tune ? "" : "hidden"}>
            <h3 className="mb-2 text-xs font-bold tracking-widest text-white/50 uppercase">Theme</h3>
            <div className="grid grid-cols-2 gap-2">
              {RIDER_THEMES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    const next = { ...save, theme: item.id };
                    saveRef.current = next;
                    setSave(next);
                    saveRider(userId, next);
                  }}
                  className={`rounded-2xl px-3 py-3 text-left ${save.theme === item.id ? "bg-white text-black" : "bg-white/10"}`}
                >
                  <span className="block text-sm font-bold">{item.name}</span>
                  <span className="mt-2 flex gap-1">
                    {item.sky.map((color) => <span key={color} className="size-3 rounded-full" style={{ background: color }} />)}
                    <span className="size-3 rounded-full" style={{ background: item.line }} />
                  </span>
                </button>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label className="cursor-pointer rounded-full bg-white px-3 py-1.5 text-xs font-black text-black">
                Upload PNG or JPG
                <input
                  type="file"
                  accept="image/png,image/jpeg,.png,.jpg,.jpeg"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    const problem = backgroundFileOk(file);
                    if (problem) {
                      toast(problem, "error");
                      return;
                    }
                    void (async () => {
                      const url = await fitBackground(file);
                      if (url.length > 1_800_000) {
                        toast("That picture is still too large after scaling", "error");
                        return;
                      }
                      saveBackground(userId, url);
                      setBackground(url);
                    })();
                  }}
                />
              </label>
              {background && (
                <button type="button" onClick={() => { saveBackground(userId, null); setBackground(null); }} className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold">
                  Use theme sky
                </button>
              )}
            </div>
            {background && <img src={background} alt="" className="mt-2 h-24 w-full rounded-2xl object-cover" />}
          </section>

          <section className={`rounded-2xl bg-white/10 p-3 ${tune ? "" : "hidden"}`}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-sm font-bold">Nexus Party</div>
                <p className="text-xs text-white/60">
                  {userId
                    ? code
                      ? <>Code <span data-i18n-skip>{code}</span> · {partyCount} in the party. Their bikes show up while you ride.</>
                      : "Create or join a party, then ride together."
                    : "Sign in to keep this garage on your account and ride with a party."}
                </p>
              </div>
              {userId && (
                <button type="button" onClick={() => setPartyOpen(true)} className="shrink-0 rounded-full bg-cyan-300 px-3 py-1.5 text-xs font-black text-black">
                  {code ? <span data-i18n-skip>{code}</span> : "Party"}
                </button>
              )}
            </div>
          </section>

          <section className={`rounded-2xl bg-white/10 p-3 ${desk === "quests" ? "" : "hidden"}`}>
            <div className="text-sm font-bold">Side quests</div>
            <ul className="mt-2 space-y-2">
              {RIDER_QUESTS.map((quest) => {
                const done = questDone(save, quest.id);
                const claimed = save.claimedQuests.includes(quest.id);
                return (
                  <li key={quest.id} className="flex items-center justify-between gap-2 text-xs">
                    <span>
                      <span className="block font-bold">{quest.name}</span>
                      <span className="text-white/55">{quest.detail} · {quest.reward}</span>
                    </span>
                    <button
                      type="button"
                      disabled={!done || claimed}
                      onClick={() => {
                        const next = claimQuest(save, quest.id);
                        if (!next) return;
                        saveRef.current = next;
                        setSave(next);
                        saveRider(userId, next);
                      }}
                      className="rounded-full bg-white px-2 py-1 font-black text-black disabled:opacity-40"
                    >
                      {claimed ? "Claimed" : done ? "Claim" : "Locked"}
                    </button>
                  </li>
                );
              })}
            </ul>
            <button
              type="button"
              disabled={save.elixirs < 1}
              onClick={() => {
                const next = drinkElixir(save);
                if (!next) return;
                saveRef.current = next;
                setSave(next);
                saveRider(userId, next);
              }}
              className="mt-3 rounded-full bg-[#ffe14a] px-3 py-1.5 text-xs font-black text-black disabled:opacity-40"
            >
              Drink elixir · {save.elixirs} left · XP boost {save.xpBoost} runs
            </button>
          </section>

          <section className={`rounded-2xl bg-white/10 p-3 ${desk === "quests" ? "" : "hidden"}`}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-sm font-bold">Rider Pass {hasPass(save) ? "· owned" : ""}</div>
                <p className="text-xs text-white/60">Level {passLevel(save.passXp)} of 20. The pass pays half again as many coins, opens ten bikes, and unlocks Violet storm and Founder night.</p>
              </div>
            </div>
            {!hasPass(save) && (
              <button
                type="button"
                disabled={save.coins < PASS_PRICE}
                onClick={() => {
                  const next = buyPass(save);
                  if (!next) return;
                  saveRef.current = next;
                  setSave(next);
                  saveRider(userId, next);
                  if (userId) void markRiderPass();
                }}
                className="mt-3 rounded-full bg-[#1d9bf0] px-4 py-2 text-xs font-black text-white disabled:opacity-40"
              >
                {save.coins < PASS_PRICE ? `Need ${PASS_PRICE} coins` : `Buy the pass · ${PASS_PRICE} coins`}
              </button>
            )}
            {!hasPremium(save) && (
              <button
                type="button"
                disabled={save.coins < PREMIUM_PASS_PRICE}
                onClick={() => {
                  const next = buyPremiumPass(save);
                  if (!next) return;
                  saveRef.current = next;
                  setSave(next);
                  saveRider(userId, next);
                  if (userId) void markRiderPremium();
                }}
                className="mt-2 rounded-full bg-[#ffe14a] px-4 py-2 text-xs font-black text-black disabled:opacity-40"
              >
                {save.coins < PREMIUM_PASS_PRICE ? `Need ${PREMIUM_PASS_PRICE} coins` : `Premium pass · ${PREMIUM_PASS_PRICE} coins`}
              </button>
            )}
            {hasPremium(save) && <p className="mt-2 text-xs text-white/60">Premium pass is on. It pays double coins and opens the last ten motors.</p>}
          </section>

          <section className={desk === "quests" ? "" : "hidden"}>
            <h3 className="mb-2 text-xs font-bold tracking-widest text-white/50 uppercase">Maps</h3>
            <div className="grid gap-2">
              {RIDER_MAPS.map((item) => {
                const open = mapOpen(save, item);
                const selected = save.map === item.id;
                const featured = loadRules().featured === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={!open}
                    onClick={() => {
                      const next = { ...save, map: item.id };
                      saveRef.current = next;
                      setSave(next);
                      saveRider(userId, next);
                    }}
                    className={`flex items-center justify-between rounded-2xl px-3 py-3 text-left ${selected ? "bg-white text-black" : "bg-white/10"} ${open ? "" : "opacity-45"}`}
                  >
                    <span>
                      <span className="block text-sm font-bold">Level {item.level} · {item.name}</span>
                      <span className={`block text-xs ${selected ? "text-black/60" : "text-white/55"}`}>
                        {open ? `Ride to ${item.target}${save.cleared.includes(item.id) ? " · cleared" : ""}${featured ? " · featured" : ""}${item.pass ? " · pass" : ""}` : item.pass && !hasPass(save) ? "Rider Pass" : `Clear level ${item.id === "tidal-relay" ? 8 : item.level - 1} first`}
                      </span>
                    </span>
                    <span className="size-3 rounded-full" style={{ background: item.line }} />
                  </button>
                );
              })}
            </div>
          </section>

          <section className={desk === "shop" || desk === "cards" ? "" : "hidden"}>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold tracking-widest text-white/50 uppercase">Skins · {save.bikes.length}/{RIDER_BIKES.length}</h3>
            </div>
            <input
              value={bikeQuery}
              onChange={(e) => setBikeQuery(e.target.value)}
              placeholder="Search bikes"
              className="mb-2 w-full rounded-xl bg-white/10 px-3 py-2 text-sm outline-none"
            />
            <div className="mb-2 flex flex-wrap gap-1">
              {(["all", "owned", "shop", "pass"] as BikeFilter[]).map((id) => (
                <button key={id} type="button" onClick={() => setBikeFilter(id)} className={`rounded-full px-3 py-1 text-xs font-bold ${bikeFilter === id ? "bg-white text-black" : "bg-white/10"}`}>
                  {id === "all" ? "All" : id === "owned" ? "Owned" : id === "shop" ? "Shop" : "Pass"}
                </button>
              ))}
            </div>
            <div className="grid max-h-80 gap-2 overflow-y-auto">
              {RIDER_BIKES.filter((item) => {
                if (bikeQuery && !item.name.toLowerCase().includes(bikeQuery.trim().toLowerCase())) return false;
                if (bikeFilter === "owned") return save.bikes.includes(item.id);
                if (bikeFilter === "shop") return !item.pass && !save.bikes.includes(item.id);
                if (bikeFilter === "pass") return !!item.pass;
                return true;
              }).map((item) => {
                const owned = save.bikes.includes(item.id);
                const selected = save.bike === item.id;
                const locked = !!item.pass && !hasPass(save);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (!owned) {
                        const next = buyBike(save, item);
                        if (!next) return;
                        saveRef.current = next;
                        setSave(next);
                        saveRider(userId, next);
                        return;
                      }
                      const next = { ...save, bike: item.id };
                      saveRef.current = next;
                      setSave(next);
                      saveRider(userId, next);
                    }}
                    className={`flex items-center justify-between rounded-2xl px-3 py-3 text-left ${selected ? "bg-white text-black" : "bg-white/10"} ${locked ? "opacity-60" : ""}`}
                  >
                    <span>
                      <span className="block text-sm font-bold">{item.name}</span>
                      <span className={`block text-xs ${selected ? "text-black/60" : "text-white/55"}`}>
                        {owned ? `Climb ${item.climb}× · coins ${item.pay}×` : locked ? "Rider Pass" : item.price === 0 ? "Claim" : item.price > save.coins ? `Need ${item.price.toLocaleString()} coins` : `Buy for ${item.price.toLocaleString()} coins`}
                      </span>
                    </span>
                    <span className="size-3 rounded-full" style={{ background: item.color }} />
                  </button>
                );
              })}
            </div>
          </section>

          <button type="button" onClick={play} className="rounded-full bg-[#39e07a] py-3 text-sm font-black text-black">
            play
          </button>
        </div>
        )}
        <RiderNav tab={tune ? "arcade" : desk} onTab={(next) => { setTune(false); setDesk(next); if (next === "shop") setBikeFilter("shop"); if (next === "cards") setBikeFilter("owned"); }} />
      </div>
    );
  }

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-[430px] flex-1 flex-col">
      <RiderTrack
      runId={runId}
      map={map}
      bikeColor={paintColor}
      engine={engineById(save.engine)}
      theme={themeById(save.theme)}
      background={background}
      best={save.best}
      multiplier={loadRules().coinMultiplier}
      elixirs={save.elixirs}
      over={over}
      earned={earned}
      cleared={clearedNow}
      onExit={(n) => {
        bank(n);
        setPhase("garage");
      }}
      onCrash={(n) => {
        bank(n);
        setScore(n);
        setOver(true);
      }}
      onAgain={() => {
        settled.current = false;
        setOver(false);
        setScore(0);
        setEarned(0);
        setClearedNow(false);
        setRunId((n) => n + 1);
      }}
    />
    </div>
  );
}
