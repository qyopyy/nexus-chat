"use client";

// Riftforge — original Nexus game: a lane battle and a block world.
// Not affiliated with League of Legends or Minecraft.

import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useApp } from "@/store/app";
import { roleRank } from "@/lib/theme";
import { useGames } from "@/store/games";
import {
  ABILITIES, DEFAULT_ADMIN, SKINS, cleanAdmin, craftPlanks, difficultyOf, emptyAccount, inRadius, mineBlock, modeOf, noteMatch, skinUnlocked, strike, tunedAbility, weaponBonus,
  type AbilityId, type Account, type AdminTune, type Block, type Difficulty, type MapId, type SkinId,
} from "@/lib/riftforge/rules";
import { loadAccount, saveAccount } from "@/lib/riftforge/account";
import { openRoom, type Room } from "@/lib/room";
import { localBest, saveLocalBest } from "@/lib/games";
import { teamColors } from "@/lib/prefs";
import { afkDue } from "@/lib/riftforge/rules";
import { logAfkKick } from "@/lib/riftforge/account";
import { playBlock } from "@/lib/riftforge/rules";
import { reconnectNow } from "@/lib/reconnect";
import Lobby, { loadSettings, saveSettings } from "./Lobby";
import VoiceChat from "./VoiceChat";
import SpotifyPanel from "@/components/nexusmap/SpotifyPanel";
import { useSpotifyUser } from "@/lib/spotifyUser";
import { spPause, spPlay } from "@/lib/spotifyPlayer";
import { act, useSpotifyNow } from "@/components/nexusmap/spotifyNow";

type Mode = "menu" | "rift" | "forge" | "skins" | "admin" | "afk";
type Save = { skin: SkinId; unlocked: SkinId[]; ore: number; wood: number; planks: number; wins: number; admin: AdminTune };

const KEY = "nx.riftforge";
const emptySave = (): Save => ({ skin: "nexus", unlocked: ["nexus"], ore: 0, wood: 0, planks: 0, wins: 0, admin: DEFAULT_ADMIN });

function loadSave(): Save {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Save> | null;
    if (!raw) return emptySave();
    const skin = SKINS.some((s) => s.id === raw.skin) ? (raw.skin as SkinId) : "nexus";
    const unlocked = (Array.isArray(raw.unlocked) ? raw.unlocked : ["nexus"]).filter((id): id is SkinId => SKINS.some((s) => s.id === id));
    return {
      skin,
      unlocked: unlocked.includes("nexus") ? unlocked : ["nexus", ...unlocked],
      ore: Math.max(0, Number(raw.ore) || 0),
      wood: Math.max(0, Number(raw.wood) || 0),
      planks: Math.max(0, Number(raw.planks) || 0),
      wins: Math.max(0, Number(raw.wins) || 0),
      admin: cleanAdmin(raw.admin),
    };
  } catch {
    return emptySave();
  }
}
function writeSave(s: Save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private mode */
  }
}

const COLS = 28;
const ROWS = 16;

function freshWorld(): Block[] {
  const g: Block[] = Array(COLS * ROWS).fill("grass");
  for (let y = 8; y < ROWS; y++) for (let x = 0; x < COLS; x++) g[y * COLS + x] = y === 8 ? "dirt" : "stone";
  for (let i = 0; i < 18; i++) g[(6 + (i % 3)) * COLS + (2 + (i * 3) % 24)] = "ore";
  for (let i = 0; i < 8; i++) g[5 * COLS + (1 + i * 3)] = "wood";
  return g;
}

export default function Riftforge({ onBack, mobile }: { onBack: () => void; mobile?: boolean }) {
  const rank = useApp((s) => roleRank(s.userId ? s.profiles[s.userId]?.site_role : null));
  const staff = rank >= 3;
  const [mode, setMode] = useState<Mode>("menu");
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(pointer: coarse)");
    const apply = () => setPhone(q.matches);
    apply();
    q.addEventListener("change", apply);
    return () => q.removeEventListener("change", apply);
  }, []);
  const [save, setSave] = useState<Save>(emptySave);
  const [account, setAccount] = useState<Account>(emptyAccount);
  const [mapId, setMapId] = useState<MapId>("mid");
  const [difficulty, setDifficulty] = useState<Difficulty>("normal");
  const [code, setCode] = useState("");
  const [ping, setPing] = useState<number | null>(null);
  const signedIn = useApp((s) => !!s.userId);
  const myId = useApp((s) => s.userId ?? "");
  const myName = useApp((s) => (s.userId ? s.profiles[s.userId]?.display_name : "Player") ?? "Player");
  const joinCode = useGames((s) => s.joinCode);
  const joinFor = useGames((s) => s.joinGame);
  const [note, setNote] = useState("");
  const [matchKey, setMatchKey] = useState(0);
  const [link, setLink] = useState<"live" | "offline" | "reconnecting">("live");
  const [music, setMusic] = useState(false);
  const spotifyOn = useSpotifyUser((s) => s.connected);
  const now = useSpotifyNow(false, spotifyOn && !music);
  useEffect(() => {
    const on = (e: Event) => setLink((e as CustomEvent<"live" | "offline" | "reconnecting">).detail);
    window.addEventListener("nexus:link", on);
    return () => window.removeEventListener("nexus:link", on);
  }, []);
  useEffect(() => setSave(loadSave()), []);
  useEffect(() => {
    if (!signedIn) return;
    void loadAccount().then((res) => {
      if (res.account) {
        setAccount(res.account);
        if (SKINS.some((s) => s.id === res.account?.skin)) patch({ skin: res.account.skin });
      } else if (res.error) setNote(res.error);
    });
    // patch is stable enough for the first load
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn]);
  useEffect(() => {
    if (joinCode && joinFor === "riftforge") {
      setCode(joinCode);
      setMode("rift");
      useGames.setState({ joinCode: null });
    }
  }, [joinCode, joinFor]);
  const patch = (p: Partial<Save>) => {
    setSave((cur) => {
      const next = { ...cur, ...p };
      writeSave(next);
      return next;
    });
  };

  return (
    <div className="relative flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#070b14] text-white">
      <header className={`flex shrink-0 items-center gap-2 border-b border-white/10 px-3 ${mobile || phone ? "pt-safe-3 pb-2" : "py-2"}`}>
        <button type="button" onClick={mode === "menu" ? onBack : () => setMode("menu")} className="grid size-9 place-items-center rounded-full bg-white/10" aria-label="Back">
          <ArrowLeft className="size-5" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-black tracking-wide">RIFTFORGE</div>
          <div className="truncate text-[11px] text-white/50">{now.state?.track ? `${now.state.playing ? "Playing" : "Paused"} · ${now.state.track.name}` : "Lane battle and a block world · phone and desktop"}</div>
        </div>
        {now.state?.track && (
          <button type="button" onClick={() => void (now.state?.playing ? act(spPause) : act(() => spPlay()))} className="rounded-full bg-[#1db954] px-3 py-1 text-xs font-bold text-black">{now.state.playing ? "Pause" : "Play"}</button>
        )}
        <button type="button" onClick={() => setMusic(true)} className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold">Music</button>
      </header>
      {mode === "menu" && (
        <Lobby
          account={account}
          setAccount={setAccount}
          staff={staff}
          rank={rank}
          signedIn={signedIn}
          code={code}
          setCode={setCode}
          map={mapId}
          setMap={setMapId}
          difficulty={difficulty}
          setDifficulty={setDifficulty}
          ping={ping}
          onPlay={() => {
            const why = playBlock(account);
            if (why) {
              setNote(why);
              return;
            }
            setMode(modeOf(mapId).forge ? "forge" : "rift");
          }}
        />
      )}
      {note && mode === "menu" && <p className="px-4 pb-2 text-xs text-amber-200">{note} · wins {save.wins} · best {localBest("riftforge").toLocaleString()}</p>}
      {mode === "afk" && (
        <div className="mx-auto flex max-w-lg flex-col gap-3 p-6">
          <h2 className="text-xl font-black">Removed for inactivity</h2>
          <p className="text-sm text-white/70">You stood still without moving or using an input for 5 minutes, so you left the match.</p>
          <p className="text-sm font-bold text-amber-200">Repeated AFK can result in a ban.</p>
          <button type="button" onClick={() => { setMatchKey((k) => k + 1); setMode(modeOf(mapId).forge ? "forge" : "rift"); }} className="rounded-full bg-white py-3 font-black text-black">Rejoin</button>
          <button type="button" onClick={() => setMode("menu")} className="rounded-full bg-white/10 py-3 font-bold">Back to the lobby</button>
        </div>
      )}
      {music && (
        <div className="absolute inset-0 z-30">
          <SpotifyPanel signedIn={signedIn} returnTo="/?game=riftforge" deviceName="Riftforge" onClose={() => setMusic(false)} onNeedSignIn={() => { setMusic(false); setNote("Sign in to Nexus first. Spotify stays on your Nexus account."); }} />
        </div>
      )}
      {(mode === "rift" || mode === "forge") && (
        <Playfield
          key={matchKey}
          mode={mode}
          mobile={phone}
          save={{ ...save, skin: account.skin }}
          code={code}
          meId={myId}
          myName={myName}
          mapId={mapId}
          pace={difficultyOf(difficulty).pace * modeOf(mapId).pace}
          hpScale={difficultyOf(difficulty).hp * modeOf(mapId).hp}
          onPing={setPing}
          onAfk={() => {
            setMode("afk");
            void logAfkKick();
          }}
          link={link}
          onRejoin={() => setMatchKey((k) => k + 1)}
          onSave={(p, msg) => {
            patch(p);
            if (msg) setNote(msg);
          }}
          hard={difficulty === "hard"}
          premium={account.passPremium}
          verified={account.verified}
          weaponRank={account.weaponRanks[account.weapon] ?? 0}
          onMatch={(result) => {
            const next = noteMatch(account, result);
            setAccount(next);
            if (signedIn) void saveAccount(next);
          }}
        />
      )}
    </div>
  );
}

function AdminPane({ staff, admin, onChange, onGrant }: { staff: boolean; admin: AdminTune; onChange: (a: AdminTune) => void; onGrant: () => void }) {
  if (!staff) {
    return <p className="p-4 text-sm text-white/60">The admin panel is for Nexus owners and admins. Everyone else plays with the standard rules.</p>;
  }
  const set = (p: Partial<AdminTune>) => onChange(cleanAdmin({ ...admin, ...p }));
  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-3 overflow-y-auto p-4 text-sm">
      <p className="text-white/60">These rules apply on this device for the next Rift and Forge sessions.</p>
      <label className="flex items-center justify-between gap-3">Damage {admin.damage.toFixed(2)}
        <input type="range" min={0.25} max={4} step={0.25} value={admin.damage} onChange={(e) => set({ damage: Number(e.target.value) })} />
      </label>
      <label className="flex items-center justify-between gap-3">Cooldown {admin.cooldown.toFixed(2)}
        <input type="range" min={0.25} max={2} step={0.25} value={admin.cooldown} onChange={(e) => set({ cooldown: Number(e.target.value) })} />
      </label>
      <label className="flex items-center justify-between">God mode
        <input type="checkbox" checked={admin.god} onChange={(e) => set({ god: e.target.checked })} />
      </label>
      <label className="flex items-center justify-between">Unlock every skin
        <input type="checkbox" checked={admin.allSkins} onChange={(e) => set({ allSkins: e.target.checked })} />
      </label>
      <label className="flex items-center justify-between gap-3">Starting ore {admin.startOre}
        <input type="range" min={0} max={40} step={1} value={admin.startOre} onChange={(e) => set({ startOre: Number(e.target.value) })} />
      </label>
      <button type="button" onClick={onGrant} className="rounded-full bg-amber-300 px-4 py-2 font-bold text-black">Grant 8 ore and all skins now</button>
    </div>
  );
}

type PlayProps = {
  mode: "rift" | "forge";
  mobile: boolean;
  save: Save;
  code: string;
  meId: string;
  myName: string;
  mapId: string;
  pace: number;
  hpScale: number;
  onPing: (ms: number) => void;
  onAfk: () => void;
  link: "live" | "offline" | "reconnecting";
  onRejoin: () => void;
  onSave: (p: Partial<Save>, msg?: string) => void;
  onMatch: (result: { win: boolean; hard: boolean }) => void;
  hard: boolean;
  premium: boolean;
  verified: boolean;
  weaponRank: number;
};

function Playfield({ mode, mobile, save, code, meId, myName, mapId, pace, hpScale, onPing, onAfk, link, onRejoin, onSave, onMatch, hard, premium, verified, weaponRank }: PlayProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const hud = useRef<HTMLDivElement>(null);
  const cds = useRef<Record<AbilityId, HTMLSpanElement | null>>({ q: null, w: null, e: null, r: null });
  const api = useRef({ cast: (_id: AbilityId) => {}, aim: (_x: number, _y: number) => {}, move: (_x: number, _y: number) => {}, mine: () => {}, place: () => {}, shoot: () => {}, burst: () => {} });
  const giveUp = useRef(false);
  const firing = useRef(0);
  const stick = useRef({ x: 0, y: 0, on: false });
  const stage = useRef<HTMLDivElement>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [prefs, setPrefs] = useState(loadSettings);
  const applyPrefs = (next: ReturnType<typeof loadSettings>) => {
    setPrefs(next);
    saveSettings(next);
  };
  const onMatchRef = useRef(onMatch);
  onMatchRef.current = onMatch;

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const pen0 = cv.getContext("2d");
    if (!pen0) return;
    const pen: CanvasRenderingContext2D = pen0;
    const admin = save.admin;
    const palette = teamColors();
    const color = palette?.ally ?? SKINS.find((s) => s.id === save.skin)?.color ?? "#5eead4";
    const enemy = palette?.enemy ?? "#fb7185";
    let ore = save.ore;
    const bonus = admin.startOre;
    let wood = save.wood;
    let planks = save.planks;
    const world = mode === "forge" ? freshWorld() : [];
    const keys = new Set<string>();
    let w = 1, h = 1, dpr = 1;
    let sharpCap = 0;
    const resize = () => {
      const box = cv.parentElement?.getBoundingClientRect();
      const r = box && box.width > 2 && box.height > 2 ? box : cv.getBoundingClientRect();
      const sharp = loadSettings().sharpness;
      const cap = sharp === "battery" ? 1 : sharp === "sharp" ? 2 : 1.5;
      sharpCap = cap;
      dpr = Math.min(cap, window.devicePixelRatio || 1);
      w = Math.max(1, r.width);
      h = Math.max(1, r.height);
      cv.width = Math.max(1, Math.floor(w * dpr));
      cv.height = Math.max(1, Math.floor(h * dpr));
      pen.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(cv.parentElement ?? cv);
    window.addEventListener("resize", resize);
    window.visualViewport?.addEventListener("resize", resize);

    const WORLD_W = mapId === "duel" ? 1400 : mapId === "bridges" ? 2800 : 2400;
    const WORLD_H = mapId === "duel" ? 1600 : 3400;
    const LANE = mapId === "bridges" ? 220 : 130;
    const me = { x: WORLD_W * 0.5, y: WORLD_H * 0.82, hp: 100, shield: 0, aim: -Math.PI / 2 };
    const foe = { x: WORLD_W * 0.5, y: WORLD_H * 0.18, hp: Math.round(140 * hpScale) };
    let nexus = Math.round(220 * hpScale);
    let enemyNexus = Math.round(220 * hpScale);
    let score = 0;
    const cdsAt: Record<AbilityId, number> = { q: 0, w: 0, e: 0, r: 0 };
    const bolts: { x: number; y: number; vx: number; vy: number; dmg: number; life: number; hue: string }[] = [];
    const minions: { x: number; y: number; hp: number; mine: boolean }[] = [];
    const floats: { x: number; y: number; t: string; life: number }[] = [];
    let spawn = 0;
    const peers: { id: string; x: number; y: number; name: string; premium: boolean; verified: boolean }[] = [];
    let room: Room | null = null;
    let sent = 0;
    let frames = 0;
    let fpsAt = performance.now();
    let fps = 0;
    let pingMs = 0;
    const live = () => loadSettings();
    if (code.length === 6 && meId) {
      room = openRoom("riftforge", code, meId, myName, ["pos", "ping", "pong", "ban", "ff"]);
      room.on("pos", (p) => {
        const id = String(p.from);
        const row = { id, x: Number(p.x) * WORLD_W, y: Number(p.y) * WORLD_H, name: String(p.name ?? "Player"), premium: p.premium === true, verified: p.verified === true };
        const i = peers.findIndex((q) => q.id === id);
        if (i >= 0) peers[i] = row;
        else peers.push(row);
      });
      room.on("ping", (p) => room?.send("pong", { t: p.t, to: p.from }));
      room.on("pong", (p) => {
        if (String(p.to) === meId) {
          pingMs = Date.now() - Number(p.t);
          onPing(pingMs);
        }
      });
      const votes = new Set<string>();
      room.on("ff", (p) => {
        votes.add(String(p.from));
        if (votes.size * 2 >= Math.max(1, peers.length + 1)) over = "lose";
      });
      room.onReady(() => {
        try {
          const banned = localStorage.getItem("nx.riftforge.ban") ?? "";
          if (banned) room?.send("ban", { id: banned });
        } catch {
          /* private mode */
        }
      });
    }
    let shake = 0;
    let shotCd = 0;
    let walking = false;
    let dest: { x: number; y: number } | null = null;
    let over = "";
    let lastActive = performance.now();
    let stillX = me.x;
    let stillY = me.y;
    let raf = 0;
    let last = performance.now();

    const fit = () => {
      if (mode === "rift") {
        me.x = WORLD_W * 0.5;
        me.y = WORLD_H * 0.82;
        foe.x = WORLD_W * 0.5;
        foe.y = WORLD_H * 0.18;
      } else {
        me.x = 3.5;
        me.y = 6.5;
      }
    };
    fit();

    const cast = (id: AbilityId) => {
      lastActive = performance.now();
      const now = performance.now() / 1000;
      if (now < cdsAt[id] || over) return;
      const a = tunedAbility(id, admin);
      const loadout = (() => { try { return localStorage.getItem("nx.riftforge.loadout") ?? "spark"; } catch { return "spark"; } })();
      a.damage = Math.round(a.damage * weaponBonus(weaponRank) * (loadout === "spark" && id === "q" ? 1.18 : 1));
      if (loadout === "bulwark") a.shield = Math.round(a.shield * 1.25);
      cdsAt[id] = now + a.cd;
      if (id === "q") bolts.push({ x: me.x, y: me.y, vx: Math.cos(me.aim) * 280, vy: Math.sin(me.aim) * 280, dmg: a.damage, life: 0.7, hue: color });
      if (id === "w") me.shield = a.shield;
      if (id === "e") {
        me.x += Math.cos(me.aim) * a.dash;
        me.y += Math.sin(me.aim) * a.dash;
      }
      if (id === "r") {
        shake = 8;
        const victims = mode === "rift" ? [foe, ...minions.filter((m) => !m.mine)] : minions;
        for (const v of victims) {
          if (inRadius(me.x, me.y, v.x, v.y, a.radius)) {
            const hit = strike(v.hp, 0, a.damage, false);
            v.hp = hit.hp;
            floats.push({ x: v.x, y: v.y, t: String(hit.dealt), life: 0.6 });
            score += hit.dealt;
          }
        }
      }
    };
    let burst = 0;
    const flashes: { x: number; y: number; a: number; life: number }[] = [];
    const shoot = (spread = 0) => {
      lastActive = performance.now();
      if (shotCd > 0 || over) return false;
      shotCd = spread === 0 ? 0.2 : 0.1;
      const a = me.aim + spread;
      const dmg = Math.round((spread === 0 ? 16 : 11) * weaponBonus(weaponRank));
      bolts.push({ x: me.x + Math.cos(a) * 18, y: me.y + Math.sin(a) * 18, vx: Math.cos(a) * 520, vy: Math.sin(a) * 520, dmg, life: 0.7, hue: spread === 0 ? "#f8fafc" : "#fbbf24" });
      flashes.push({ x: me.x, y: me.y, a, life: 0.08 });
      return true;
    };
    api.current.cast = cast;
    api.current.shoot = () => { firing.current += 1; };
    api.current.burst = () => { burst = 3; };
    api.current.aim = (x, y) => {
      me.aim = Math.atan2(y - me.y, x - me.x);
    };
    api.current.move = (x, y) => {
      stick.current.x = x;
      stick.current.y = y;
      stick.current.on = true;
    };
    const tileAt = (px: number, py: number) => {
      const ts = Math.min(w / COLS, (h - 8) / ROWS);
      const ox = (w - ts * COLS) / 2;
      const oy = (h - ts * ROWS) / 2;
      const x = Math.floor((px - ox) / ts);
      const y = Math.floor((py - oy) / ts);
      if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return null;
      return { x, y, i: y * COLS + x, ts, ox, oy };
    };
    const cell = (px: number, py: number) => tileAt(px, py);
    api.current.mine = () => {
      const ts = Math.min(w / COLS, (h - 8) / ROWS);
      const ox = (w - ts * COLS) / 2;
      const oy = (h - ts * ROWS) / 2;
      const t = cell(ox + me.x * ts, oy + me.y * ts);
      if (!t) return;
      const next = mineBlock(world[t.i], 3);
      world[t.i] = next.left;
      ore += next.ore;
      wood += next.wood;
    };
    api.current.place = () => {
      if (planks <= 0) return;
      const ts = Math.min(w / COLS, (h - 8) / ROWS);
      const ox = (w - ts * COLS) / 2;
      const oy = (h - ts * ROWS) / 2;
      const t = cell(ox + me.x * ts + ts, oy + me.y * ts);
      if (!t || (world[t.i] !== "air" && world[t.i] !== "grass")) return;
      world[t.i] = "plank";
      planks -= 1;
    };

    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      lastActive = performance.now();
      const k = e.key.toLowerCase();
      if (e.key === " " || k.startsWith("arrow")) e.preventDefault();
      keys.add(k === " " ? " " : k);
      if (e.repeat) return;
      if (k === "q" || k === "e" || k === "r") cast(k as AbilityId);
      if (k === "f" || k === "2") cast("w");
      if (k === "b" && mode === "rift") burst = 3;
      if (e.key === " " && mode === "forge") api.current.mine();
      if (k === "f" && mode === "forge") {
        const made = craftPlanks(wood);
        if (made) {
          wood = made.wood;
          planks += made.planks;
        }         else if (ore + bonus >= 4) {
          const spend = Math.min(4, ore);
          ore -= spend;
          const rest = 4 - spend;
          if (rest && bonus > 0) {
            /* starting ore is session-only; a craft still needs stored ore */
          }
          if (spend === 4 && !skinUnlocked("ember", save.unlocked, admin)) onSave({ ore, unlocked: [...save.unlocked, "ember"] }, "Ember skin unlocked");
        }
      }
    };
    const offKey = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", offKey);

    const pointer = (ev: PointerEvent) => {
      lastActive = performance.now();
      const r = cv.getBoundingClientRect();
      const x = ev.clientX - r.left;
      const y = ev.clientY - r.top;
      if (mode === "rift") {
        const world = screenToWorld(x, y);
        me.aim = Math.atan2(world.y - me.y, world.x - me.x);
        if (!mobile && ev.button === 2) dest = world;
        else firing.current += 1;
      } else {
        const ts = Math.min(w / COLS, (h - 8) / ROWS);
        const ox = (w - ts * COLS) / 2;
        const oy = (h - ts * ROWS) / 2;
        me.x = (x - ox) / ts;
        me.y = (y - oy) / ts;
        if (ev.button === 2) api.current.place();
        else api.current.mine();
      }
    };
    const aimMove = (ev: PointerEvent) => {
      if (mode !== "rift" || mobile) return;
      const r = cv.getBoundingClientRect();
      const world = screenToWorld(ev.clientX - r.left, ev.clientY - r.top);
      me.aim = Math.atan2(world.y - me.y, world.x - me.x);
    };
    const release = (ev: PointerEvent) => {
      if (ev.button === 2) return;
      firing.current = Math.max(0, firing.current - 1);
    };
    cv.addEventListener("pointerdown", pointer);
    cv.addEventListener("pointerup", release);
    cv.addEventListener("pointercancel", release);
    cv.addEventListener("pointermove", aimMove);
    const blockMenu = (e: Event) => e.preventDefault();
    cv.addEventListener("contextmenu", blockMenu);

    const step = (now: number) => {
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      const stride = (() => { try { return localStorage.getItem("nx.riftforge.loadout") === "stride"; } catch { return false; } })();
      const speed = mode === "rift" ? 168 * (stride ? 1.12 : 1) : 6;
      let mx = (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("a") || keys.has("arrowleft") ? 1 : 0);
      let my = (keys.has("s") || keys.has("arrowdown") ? 1 : 0) - (keys.has("w") || keys.has("arrowup") ? 1 : 0);
      if (stick.current.on) {
        mx = stick.current.x;
        my = stick.current.y;
      }
      if (mx || my) {
        const len = Math.hypot(mx, my) || 1;
        me.x += (mx / len) * speed * dt;
        me.y += (my / len) * speed * dt;
        dest = null;
        if (mode === "rift" && stick.current.on) me.aim = Math.atan2(my, mx);
      } else if (dest && mode === "rift") {
        const dx = dest.x - me.x;
        const dy = dest.y - me.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 10) dest = null;
        else {
          me.x += (dx / dist) * speed * dt;
          me.y += (dy / dist) * speed * dt;
        }
      }
      if (shotCd > 0) shotCd -= dt;
      walking = Boolean(mx || my || dest);
      if (burst > 0 && shoot((burst - 2) * 0.22)) burst -= 1;
      else if (firing.current > 0 || (mode === "rift" && keys.has(" "))) shoot();
      if (mode === "rift") {
        me.x = Math.max(48, Math.min(WORLD_W - 48, me.x));
        me.y = Math.max(48, Math.min(WORLD_H - 48, me.y));
        foe.x += Math.sign(me.x - foe.x) * 70 * dt;
        foe.y += Math.sign(WORLD_H * 0.55 - foe.y) * 18 * dt;
        spawn -= dt;
        if (spawn <= 0) {
          spawn = 3.4 * pace;
          minions.push({ x: WORLD_W * 0.5, y: WORLD_H * 0.16, hp: 28, mine: false });
          minions.push({ x: WORLD_W * 0.5, y: WORLD_H * 0.84, hp: 28, mine: true });
        }
        for (const m of minions) m.y += (m.mine ? -1 : 1) * 90 * dt;
        for (const b of bolts) {
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.life -= dt;
          if (inRadius(b.x, b.y, foe.x, foe.y, 22)) {
            const hit = strike(foe.hp, 0, b.dmg, false);
            foe.hp = hit.hp;
            score += hit.dealt;
            floats.push({ x: foe.x, y: foe.y, t: String(hit.dealt), life: 0.5 });
            b.life = 0;
          }
          for (const m of minions) {
            if (!m.mine && m.hp > 0 && inRadius(b.x, b.y, m.x, m.y, 16)) {
              m.hp = strike(m.hp, 0, b.dmg, false).hp;
              b.life = 0;
              score += 4;
            }
          }
        }
        for (const m of minions) {
          if (m.hp <= 0) continue;
          if (!m.mine && m.y > WORLD_H * 0.9) {
            nexus = strike(nexus, 0, 8, admin.god).hp;
            m.hp = 0;
          }
          if (m.mine && m.y < WORLD_H * 0.12) {
            enemyNexus = strike(enemyNexus, 0, 8, false).hp;
            m.hp = 0;
          }
          if (!m.mine && inRadius(m.x, m.y, me.x, me.y, 18)) {
            const hit = strike(me.hp, me.shield, 8 * dt * 4, admin.god);
            me.hp = hit.hp;
            me.shield = hit.shield;
          }
        }
        if (inRadius(foe.x, foe.y, me.x, me.y, 26)) {
          const hit = strike(me.hp, me.shield, 14 * dt, admin.god);
          me.hp = hit.hp;
          me.shield = hit.shield;
        }
        if (enemyNexus <= 0 || foe.hp <= 0) over = "win";
        if (me.hp <= 0 || nexus <= 0) over = "lose";
      } else {
        me.x = Math.max(0.4, Math.min(COLS - 0.4, me.x));
        me.y = Math.max(0.4, Math.min(ROWS - 0.4, me.y));
      }
      for (let i = bolts.length - 1; i >= 0; i--) if (bolts[i].life <= 0) bolts.splice(i, 1);
      for (let i = minions.length - 1; i >= 0; i--) if (minions[i].hp <= 0) minions.splice(i, 1);
      for (const f of floats) f.life -= dt;
      for (let i = floats.length - 1; i >= 0; i--) if (floats[i].life <= 0) floats.splice(i, 1);
      if (Math.hypot(me.x - stillX, me.y - stillY) > 1 || stick.current.on) {
        lastActive = now;
        stillX = me.x;
        stillY = me.y;
      }
      if (!over && giveUp.current) {
        giveUp.current = false;
        room?.send("ff", {});
        over = "lose";
      }
      if (!over && afkDue(lastActive, now)) over = "afk";
      const prefs = live();
      if (prefs.sharpness === "battery" ? sharpCap !== 1 : prefs.sharpness === "sharp" ? sharpCap !== 2 : sharpCap !== 1.5) resize();
      shake = prefs.shake ? Math.max(0, shake - dt * 18) : 0;
      frames += 1;
      if (now - fpsAt > 500) {
        fps = Math.round((frames * 1000) / (now - fpsAt));
        frames = 0;
        fpsAt = now;
        if (room) room.send("ping", { t: Date.now() });
      }
      if (room && now - sent > 100) {
        room.send("pos", { x: me.x / WORLD_W, y: me.y / WORLD_H, name: myName, premium, verified });
        sent = now;
      }

      pen.clearRect(0, 0, w, h);
      const grd = pen.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, "#12082a");
      grd.addColorStop(1, "#071018");
      pen.fillStyle = grd;
      pen.fillRect(0, 0, w, h);
      pen.save();
      if (shake) pen.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      if (mode === "rift") drawRift();
      else drawForge();
      pen.restore();

      const bar = hud.current;
      if (bar) bar.textContent = `${prefs.fps ? fps + " fps" : ""}${prefs.ping && code ? " · " + pingMs + " ms" : ""}${prefs.fps || (prefs.ping && code) ? " · " : ""}${mode === "rift" ? "" : ""}` + (mode === "rift"
        ? `You ${Math.ceil(me.hp)} · Nexus ${Math.ceil(nexus)} · Rival ${Math.ceil(enemyNexus)} · ${Math.floor(score)}`
        : `Ore ${ore + bonus} · Wood ${wood} · Planks ${planks} · F craft · click a block to mine`);
      const t = now / 1000;
      (Object.keys(cdsAt) as AbilityId[]).forEach((id) => {
        const el = cds.current[id];
        if (el) el.textContent = t < cdsAt[id] ? (cdsAt[id] - t).toFixed(1) : id === "w" ? "F" : id.toUpperCase();
      });
      if (over) {
        cancelAnimationFrame(raf);
        if (over === "afk") onAfk();
        else if (over === "win") {
          saveLocalBest("riftforge", Math.floor(score + enemyNexus));
          onSave({ wins: save.wins + 1, ore, wood, planks }, "Rift cleared");
          onMatchRef.current({ win: true, hard });
        } else {
          onSave({ ore, wood, planks });
          if (over === "lose") onMatchRef.current({ win: false, hard });
        }
        return;
      }
      raf = requestAnimationFrame(step);
    };

    function shineName(text: string, x: number, y: number, gold: boolean, checked = false) {
      pen.font = "700 12px sans-serif";
      pen.textAlign = "center";
      if (gold && !document.documentElement.classList.contains("reduce-motion")) {
        const shift = (Math.sin(performance.now() / 280) + 1) / 2;
        pen.fillStyle = shift > 0.5 ? "#fff6c8" : "#f0b232";
      } else pen.fillStyle = gold ? "#f0b232" : "#fff";
      pen.fillText(text, x, y);
      if (checked) {
        const mark = x + pen.measureText(text).width / 2 + 9;
        pen.fillStyle = "#1d9bf0";
        pen.beginPath();
        pen.arc(mark, y - 4, 6, 0, Math.PI * 2);
        pen.fill();
        pen.strokeStyle = "#fff";
        pen.lineWidth = 1.4;
        pen.beginPath();
        pen.moveTo(mark - 3, y - 4);
        pen.lineTo(mark - 1, y - 2);
        pen.lineTo(mark + 3, y - 6);
        pen.stroke();
      }
      pen.textAlign = "left";
    }
    function lens() {
      const zoom = loadSettings().zoom;
      const across = zoom === "close" ? 5.5 : zoom === "wide" ? 13 : 8.5;
      return Math.max(0.35, Math.min(2.4, Math.min(w, h) / (across * 72)));
    }
    function cam() {
      const s = lens();
      return { x: me.x - w / (2 * s), y: me.y - h / (2 * s), s };
    }
    function toScreen(x: number, y: number) {
      const c = cam();
      return { x: (x - c.x) * c.s, y: (y - c.y) * c.s };
    }
    function screenToWorld(sx: number, sy: number) {
      const c = cam();
      return { x: sx / c.s + c.x, y: sy / c.s + c.y };
    }
    function tile(sx: number, sy: number, tw: number, th: number, fill: string) {
      pen.beginPath();
      pen.moveTo(sx, sy - th);
      pen.lineTo(sx + tw, sy);
      pen.lineTo(sx, sy + th);
      pen.lineTo(sx - tw, sy);
      pen.closePath();
      pen.fillStyle = fill;
      pen.fill();
    }
    function barAbove(sx: number, sy: number, hp: number, max: number, fill: string, k: number) {
      pen.fillStyle = "#111";
      pen.fillRect(sx - 16 * k, sy - 28 * k, 32 * k, 4 * k);
      pen.fillStyle = fill;
      pen.fillRect(sx - 16 * k, sy - 28 * k, 32 * k * Math.max(0, Math.min(1, hp / max)), 4 * k);
    }
    function unit(x: number, y: number, fill: string, label: string, hp: number, max: number, gold = false, checked = false, aim = -Math.PI / 2, moving = false) {
      const p = toScreen(x, y);
      const k = Math.max(0.7, Math.min(1.8, lens() / 0.85));
      p.y -= Math.sin(performance.now() / 220 + x * 0.01) * 2 * k;
      pen.fillStyle = "rgba(0,0,0,.35)";
      pen.beginPath();
      pen.ellipse(p.x, p.y + 6 * k, 12 * k, 5 * k, 0, 0, Math.PI * 2);
      pen.fill();
      pen.fillStyle = fill;
      pen.beginPath();
      pen.ellipse(p.x, p.y, 11 * k, 14 * k, 0, 0, Math.PI * 2);
      pen.fill();
      pen.fillStyle = "#f3d2b3";
      pen.beginPath();
      pen.arc(p.x, p.y - 12 * k, 6 * k, 0, Math.PI * 2);
      pen.fill();
      const stride = moving ? Math.sin(performance.now() / 110) * 5 * k : 0;
      pen.fillStyle = "#0f172a";
      pen.fillRect(p.x - 7 * k, p.y + 4 * k, 4 * k, 9 * k + stride);
      pen.fillRect(p.x + 3 * k, p.y + 4 * k, 4 * k, 9 * k - stride);
      pen.strokeStyle = "#e2e8f0";
      pen.lineWidth = 4 * k;
      pen.beginPath();
      pen.moveTo(p.x + 4 * k, p.y - 2 * k);
      pen.lineTo(p.x + Math.cos(aim) * 24 * k, p.y + Math.sin(aim) * 24 * k);
      pen.stroke();
      barAbove(p.x, p.y, hp, max, fill, k);
      shineName(label, p.x, p.y - 34 * k, gold, checked);
    }
    function drawRift() {
      const g0 = pen.createLinearGradient(0, 0, 0, h);
      g0.addColorStop(0, "#14301c");
      g0.addColorStop(1, "#0c2416");
      pen.fillStyle = g0;
      pen.fillRect(0, 0, w, h);
      const view = cam();
      const night = mapId === "night";
      const tilePx = 72 * view.s;
      const x0 = Math.max(0, Math.floor(view.x / 72) - 1);
      const y0 = Math.max(0, Math.floor(view.y / 72) - 1);
      const x1 = Math.min(Math.ceil(WORLD_W / 72), Math.ceil((view.x + w / view.s) / 72) + 1);
      const y1 = Math.min(Math.ceil(WORLD_H / 72), Math.ceil((view.y + h / view.s) / 72) + 1);
      for (let ty = y0; ty < y1; ty++) {
        for (let tx = x0; tx < x1; tx++) {
          const wx = tx * 72;
          const wy = ty * 72;
          const lane = Math.abs(wx + 36 - WORLD_W / 2) < LANE;
          const river = Math.abs(wy - WORLD_H * 0.5) < 54 && !lane;
          const s = toScreen(wx, wy);
          const grass = night ? ((tx + ty) % 2 ? "#12301c" : "#0c2416") : (tx + ty) % 2 ? "#1f7a38" : "#166534";
          pen.fillStyle = river ? "#0e7490" : lane ? (night ? "#3f3a32" : "#a08a62") : grass;
          pen.fillRect(s.x, s.y, tilePx + 1, tilePx + 1);
          if (!lane && !river && (tx * 13 + ty * 7) % 11 === 0) {
            pen.fillStyle = night ? "#14532d" : "#15803d";
            pen.beginPath();
            pen.arc(s.x + tilePx * 0.5, s.y + tilePx * 0.38, tilePx * 0.22, 0, Math.PI * 2);
            pen.fill();
            pen.fillStyle = "#78350f";
            pen.fillRect(s.x + tilePx * 0.46, s.y + tilePx * 0.46, tilePx * 0.08, tilePx * 0.22);
          }
        }
      }
      const top = toScreen(WORLD_W * 0.5, WORLD_H * 0.08);
      const bot = toScreen(WORLD_W * 0.5, WORLD_H * 0.92);
      crystal(top.x, top.y, "#f87171", enemyNexus / 220);
      crystal(bot.x, bot.y, color, nexus / 220);
      for (const p of peers) unit(p.x, p.y, p.premium ? "#f0b232" : "#e2e8f0", p.name, 100, 100, p.premium, p.verified);
      for (const m of minions) unit(m.x, m.y, m.mine ? color : enemy, "", m.hp, 28);
      unit(foe.x, foe.y, enemy, "Rival", foe.hp, 140);
      unit(me.x, me.y, color, myName || "You", me.hp, 100, premium, verified, me.aim, walking);
      for (const f of flashes) {
        const s = toScreen(f.x + Math.cos(f.a) * 24, f.y + Math.sin(f.a) * 24);
        pen.fillStyle = "rgba(255,244,180,.9)";
        pen.beginPath();
        pen.arc(s.x, s.y, 7, 0, Math.PI * 2);
        pen.fill();
        f.life -= 0.016;
      }
      for (let i = flashes.length - 1; i >= 0; i--) if (flashes[i].life <= 0) flashes.splice(i, 1);
      const aim = toScreen(me.x + Math.cos(me.aim) * 40, me.y + Math.sin(me.aim) * 40);
      const meS = toScreen(me.x, me.y);
      pen.strokeStyle = color;
      pen.beginPath();
      pen.moveTo(meS.x, meS.y);
      pen.lineTo(aim.x, aim.y);
      pen.stroke();
      for (const b of bolts) {
        const s = toScreen(b.x, b.y);
        blob(s.x, s.y, b.hue, 4);
      }
      pen.fillStyle = "#fff";
      pen.font = "12px sans-serif";
      for (const f of floats) {
        const s = toScreen(f.x, f.y);
        pen.fillText(f.t, s.x, s.y);
      }
      const map = Math.round(Math.min(120, Math.max(72, Math.min(w, h) * 0.22)));
      const foot = mobile ? 108 : 16;
      const mx0 = Math.max(8, w - map - 12);
      const my0 = Math.max(8, h - map - foot);
      pen.fillStyle = "rgba(0,0,0,.72)";
      pen.fillRect(mx0, my0, map, map);
      pen.strokeStyle = "#c8aa6e";
      pen.strokeRect(mx0, my0, map, map);
      const dot = (x: number, y: number, c: string) => {
        pen.fillStyle = c;
        pen.fillRect(mx0 + 2 + (x / WORLD_W) * (map - 6), my0 + 2 + (y / WORLD_H) * (map - 6), 4, 4);
      };
      dot(me.x, me.y, color);
      dot(foe.x, foe.y, enemy);
      for (const m of minions) dot(m.x, m.y, m.mine ? color : enemy);
      if (over) banner(over === "win" ? "Rift cleared" : "Nexus fell");
    }
    function drawForge() {
      const ts = Math.min(w / COLS, (h - 8) / ROWS);
      const ox = (w - ts * COLS) / 2;
      const oy = (h - ts * ROWS) / 2;
      const paint: Record<Block, string> = { air: "#0b1220", grass: "#166534", dirt: "#78350f", stone: "#57534e", ore: "#fbbf24", wood: "#14532d", plank: "#d6b48a" };
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          pen.fillStyle = paint[world[y * COLS + x]];
          pen.fillRect(ox + x * ts + 1, oy + y * ts + 1, ts - 2, ts - 2);
        }
      }
      blob(ox + me.x * ts, oy + me.y * ts, color, ts * 0.35);
      shineName(myName || "You", ox + me.x * ts, oy + me.y * ts - ts * 0.55, premium);
    }
    function blob(x: number, y: number, fill: string, r: number) {
      const g = pen.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r);
      g.addColorStop(0, "#fff");
      g.addColorStop(0.35, fill);
      g.addColorStop(1, "rgba(0,0,0,.2)");
      pen.fillStyle = g;
      pen.beginPath();
      pen.arc(x, y, r, 0, Math.PI * 2);
      pen.fill();
    }
    function crystal(x: number, y: number, fill: string, k: number) {
      const s = Math.max(0.7, Math.min(1.8, lens() / 0.85));
      pen.save();
      pen.translate(x, y);
      pen.scale(s, s);
      pen.fillStyle = fill;
      pen.globalAlpha = 0.35 + 0.65 * Math.max(0, k);
      pen.beginPath();
      pen.moveTo(0, -18);
      pen.lineTo(12, 0);
      pen.lineTo(0, 18);
      pen.lineTo(-12, 0);
      pen.fill();
      pen.restore();
    }
    function banner(text: string) {
      pen.fillStyle = "rgba(0,0,0,.55)";
      pen.fillRect(0, h / 2 - 28, w, 56);
      pen.fillStyle = "#fff";
      pen.font = "700 22px sans-serif";
      pen.textAlign = "center";
      pen.fillText(text, w / 2, h / 2 + 8);
      pen.textAlign = "left";
    }

    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", offKey);
      window.removeEventListener("resize", resize);
      window.visualViewport?.removeEventListener("resize", resize);
      cv.removeEventListener("pointerdown", pointer);
      cv.removeEventListener("pointerup", release);
      cv.removeEventListener("pointercancel", release);
      cv.removeEventListener("pointermove", aimMove);
      cv.removeEventListener("contextmenu", blockMenu);
      room?.leave();
      onSave({ ore, wood, planks });
    };
    // The match reads the save once when the field mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  return (
    <div ref={stage} className="relative min-h-0 flex-1 overflow-hidden">
      <canvas ref={canvas} className="absolute inset-0 h-full w-full touch-none" />
      {link !== "live" && (
        <div className="absolute inset-0 z-20 grid content-center justify-items-center gap-3 bg-black/75 p-6 text-center">
          <p className="text-lg font-black">{link === "offline" ? "Internet connection lost" : "Reconnecting to the match"}</p>
          <button type="button" onClick={() => reconnectNow()} className="rounded-full bg-white px-5 py-2 font-black text-black">Reconnect</button>
          <button type="button" onClick={onRejoin} className="rounded-full bg-white/15 px-5 py-2 font-bold">Rejoin</button>
        </div>
      )}
      <div ref={hud} className="game-hud pointer-events-none absolute top-2 left-3 max-w-[70%] text-xs font-bold text-white/80" />
      {code && meId && (
        <div className="absolute top-8 right-2 z-10 w-56 max-w-[42%]">
          <VoiceChat code={code} meId={meId} name={myName || "Player"} />
        </div>
      )}
      <button type="button" onClick={() => setOptionsOpen((v) => !v)} className="absolute top-10 right-3 z-10 rounded-full bg-black/60 px-3 py-1 text-[11px] font-bold text-[#f0e6d2] ring-1 ring-[#c8aa6e]">Options</button>
      {optionsOpen && (
        <div className="absolute inset-x-3 top-12 z-20 max-h-[70%] overflow-y-auto rounded-2xl bg-[#0c1220]/95 p-3 text-sm ring-1 ring-white/15">
          <div className="mb-2 font-black">Match options</div>
          <div className="mb-2 flex flex-wrap gap-2">
            {(["close", "normal", "wide"] as const).map((id) => (
              <button key={id} type="button" onClick={() => applyPrefs({ ...prefs, zoom: id })} className={`rounded-full px-3 py-1 text-xs font-bold ${prefs.zoom === id ? "bg-white text-black" : "bg-white/10"}`}>{id === "close" ? "Close view" : id === "wide" ? "Wide view" : "Normal view"}</button>
            ))}
          </div>
          <div className="mb-2 flex flex-wrap gap-2">
            {(["battery", "balanced", "sharp"] as const).map((id) => (
              <button key={id} type="button" onClick={() => applyPrefs({ ...prefs, sharpness: id })} className={`rounded-full px-3 py-1 text-xs font-bold ${prefs.sharpness === id ? "bg-white text-black" : "bg-white/10"}`}>{id === "battery" ? "Battery" : id === "sharp" ? "Sharp" : "Balanced"}</button>
            ))}
          </div>
          <label className="mb-2 flex items-center justify-between text-xs"><span>Screen shake</span><input type="checkbox" checked={prefs.shake} onChange={(e) => applyPrefs({ ...prefs, shake: e.target.checked })} /></label>
          <label className="mb-2 flex items-center justify-between text-xs"><span>FPS</span><input type="checkbox" checked={prefs.fps} onChange={(e) => applyPrefs({ ...prefs, fps: e.target.checked })} /></label>
          {mobile && <label className="mb-2 flex items-center justify-between text-xs"><span>Stick on the right</span><input type="checkbox" checked={prefs.leftHand} onChange={(e) => applyPrefs({ ...prefs, leftHand: e.target.checked })} /></label>}
          {!mobile && <label className="mb-2 flex items-center justify-between text-xs"><span>Control bar</span><input type="checkbox" checked={prefs.controls} onChange={(e) => applyPrefs({ ...prefs, controls: e.target.checked })} /></label>}
          <button type="button" onClick={() => { const el = stage.current; if (!el) return; if (document.fullscreenElement) void document.exitFullscreen(); else void el.requestFullscreen?.(); }} className="rounded-full bg-white/15 px-3 py-1 text-xs font-bold">Fullscreen</button>
          <p className="mt-2 text-[11px] leading-relaxed text-white/60">{mobile ? "The stick moves. Tap the field to shoot. Ability keys are on the computer." : "WASD moves. Mouse aims. Hold click or Space to shoot. Q bolt, F shield, E dash, R ultimate, B burst. Right-click walks."}</p>
        </div>
      )}
      {!mobile && mode === "rift" && prefs.controls && (
        <div className="absolute inset-x-0 bottom-3 z-10 flex justify-center px-3" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
          <div className="flex items-end gap-2 rounded-2xl bg-black/55 px-2 py-2 ring-1 ring-[#c8aa6e]/50">
            {(["q", "w", "e", "r"] as AbilityId[]).map((id) => (
              <button key={id} type="button" onClick={() => api.current.cast(id)} className="grid h-14 w-12 place-items-center border border-[#c8aa6e] bg-[#1e2328]/90 text-[#f0e6d2]" aria-label={ABILITIES[id].name}>
                <span ref={(el) => { cds.current[id] = el; }} className="text-sm font-black">{id === "w" ? "F" : id.toUpperCase()}</span>
                <span className="text-[9px] text-white/50">{id === "q" ? "Bolt" : id === "w" ? "Shield" : id === "e" ? "Dash" : "Ult"}</span>
              </button>
            ))}
            <button type="button" className="grid h-14 w-14 place-items-center rounded-full bg-[#f8fafc] text-black" aria-label="Shoot" onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); api.current.shoot(); }} onPointerUp={() => { firing.current = Math.max(0, firing.current - 1); }} onPointerCancel={() => { firing.current = Math.max(0, firing.current - 1); }}>
              <span className="text-xs font-black">Fire</span>
            </button>
            <button type="button" className="grid h-14 w-12 place-items-center rounded-full border border-[#c8aa6e] bg-[#1e2328] text-[#f0e6d2]" aria-label="Burst" onPointerDown={(e) => { e.preventDefault(); api.current.burst(); }}>
              <span className="text-xs font-black">B</span>
              <span className="text-[9px] text-white/50">Burst</span>
            </button>
          </div>
        </div>
      )}
      <button type="button" onClick={() => { giveUp.current = true; }} className="absolute top-10 left-3 rounded-full bg-black/60 px-3 py-1 text-[11px] font-bold text-[#f0e6d2] ring-1 ring-[#c8aa6e]">Surrender</button>
      {mobile && <Stick right={loadSettings().leftHand} onMove={(x, y) => api.current.move(x, y)} onEnd={() => { stick.current = { x: 0, y: 0, on: false }; }} />}
      {mode === "forge" && (
        <div className="absolute bottom-3 left-24 flex gap-2" style={{ marginBottom: "env(safe-area-inset-bottom)" }}>
          <button type="button" className="rounded-full bg-black/55 px-3 py-2 text-xs font-bold" onClick={() => api.current.mine()}>Mine</button>
          <button type="button" className="rounded-full bg-black/55 px-3 py-2 text-xs font-bold" onClick={() => api.current.place()}>Place</button>
        </div>
      )}
    </div>
  );
}

function Stick({ onMove, onEnd, right }: { onMove: (x: number, y: number) => void; onEnd: () => void; right?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = (e: React.PointerEvent) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const x = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    const y = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const len = Math.hypot(x, y) || 1;
    onMove(Math.max(-1, Math.min(1, x / Math.max(1, len))), Math.max(-1, Math.min(1, y / Math.max(1, len))));
  };
  return (
    <div
      ref={ref}
      className={`absolute bottom-4 size-24 rounded-full bg-white/10 ring-1 ring-white/20 ${right ? "right-4" : "left-4"}`}
      style={{ bottom: "calc(env(safe-area-inset-bottom) + 1rem)", touchAction: "none" }}
      onPointerDown={drag}
      onPointerMove={(e) => e.buttons && drag(e)}
      onPointerUp={onEnd}
      onPointerCancel={onEnd}
    />
  );
}
