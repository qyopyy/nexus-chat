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
import Lobby, { loadSettings } from "./Lobby";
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
  const [touch, setTouch] = useState(!!mobile);
  useEffect(() => {
    const q = window.matchMedia("(pointer: coarse), (max-width: 800px)");
    const apply = () => setTouch(!!mobile || q.matches);
    apply();
    q.addEventListener("change", apply);
    return () => q.removeEventListener("change", apply);
  }, [mobile]);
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
    <div className="relative flex h-full min-h-0 flex-col bg-[#070b14] text-white">
      <header className="flex shrink-0 items-center gap-2 border-b border-white/10 px-3 py-2">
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
          mobile={touch}
          save={{ ...save, skin: account.skin }}
          code={code}
          meId={myId}
          myName={myName}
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
  weaponRank: number;
};

function Playfield({ mode, mobile, save, code, meId, myName, pace, hpScale, onPing, onAfk, link, onRejoin, onSave, onMatch, hard, premium, weaponRank }: PlayProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const hud = useRef<HTMLDivElement>(null);
  const cds = useRef<Record<AbilityId, HTMLSpanElement | null>>({ q: null, w: null, e: null, r: null });
  const api = useRef({ cast: (_id: AbilityId) => {}, aim: (_x: number, _y: number) => {}, move: (_x: number, _y: number) => {}, mine: () => {}, place: () => {} });
  const stick = useRef({ x: 0, y: 0, on: false });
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
    const resize = () => {
      const r = cv.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = Math.max(1, r.width);
      h = Math.max(1, r.height);
      cv.width = Math.floor(w * dpr);
      cv.height = Math.floor(h * dpr);
      pen.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(cv);

    const me = { x: w * 0.5, y: h * 0.72, hp: 100, shield: 0, aim: -Math.PI / 2 };
    const foe = { x: w * 0.5, y: h * 0.22, hp: Math.round(140 * hpScale) };
    let nexus = Math.round(220 * hpScale);
    let enemyNexus = Math.round(220 * hpScale);
    let score = 0;
    const cdsAt: Record<AbilityId, number> = { q: 0, w: 0, e: 0, r: 0 };
    const bolts: { x: number; y: number; vx: number; vy: number; dmg: number; life: number; hue: string }[] = [];
    const minions: { x: number; y: number; hp: number; mine: boolean }[] = [];
    const floats: { x: number; y: number; t: string; life: number }[] = [];
    let spawn = 0;
    const peers: { id: string; x: number; y: number; name: string; premium: boolean }[] = [];
    let room: Room | null = null;
    let sent = 0;
    let frames = 0;
    let fpsAt = performance.now();
    let fps = 0;
    let pingMs = 0;
    const settings = loadSettings();
    if (code.length === 6 && meId) {
      room = openRoom("riftforge", code, meId, myName, ["pos", "ping", "pong"]);
      room.on("pos", (p) => {
        const id = String(p.from);
        const row = { id, x: Number(p.x), y: Number(p.y), name: String(p.name ?? "Player"), premium: p.premium === true };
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
    }
    let shake = 0;
    let over = "";
    let lastActive = performance.now();
    let stillX = me.x;
    let stillY = me.y;
    let raf = 0;
    let last = performance.now();

    const fit = () => {
      if (mode === "rift") {
        me.x = w * 0.5;
        me.y = h * 0.72;
        foe.x = w * 0.5;
        foe.y = h * 0.22;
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
      a.damage = Math.round(a.damage * weaponBonus(weaponRank));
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
    api.current.cast = cast;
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
      lastActive = performance.now();
      keys.add(e.key.toLowerCase());
      if (e.key === "q" || e.key === "e" || e.key === "r") cast(e.key as AbilityId);
      if (e.key === "f" || e.key === "2") cast("w");
      if (e.key === " ") {
        e.preventDefault();
        if (mode === "forge") api.current.mine();
      }
      if (e.key === "f" && mode === "forge") {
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
        api.current.aim(x, y);
        me.x += Math.sign(x - me.x) * 36;
        me.y += Math.sign(y - me.y) * 36;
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
    cv.addEventListener("pointerdown", pointer);
    const blockMenu = (e: Event) => e.preventDefault();
    cv.addEventListener("contextmenu", blockMenu);

    const step = (now: number) => {
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      const speed = mode === "rift" ? 168 : 6;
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
        if (!keys.has("q") && mode === "rift") me.aim = Math.atan2(my, mx);
      }
      if (mode === "rift") {
        me.x = Math.max(36, Math.min(w - 36, me.x));
        me.y = Math.max(h * 0.38, Math.min(h - 48, me.y));
        foe.x += Math.sign(me.x - foe.x) * 28 * dt;
        spawn -= dt;
        if (spawn <= 0) {
          spawn = 3.4 * pace;
          minions.push({ x: w * 0.5, y: h * 0.18, hp: 28, mine: false });
          minions.push({ x: w * 0.5, y: h * 0.84, hp: 28, mine: true });
        }
        for (const m of minions) m.y += (m.mine ? -1 : 1) * 22 * dt;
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
          if (!m.mine && m.y > h * 0.9) {
            nexus = strike(nexus, 0, 8, admin.god).hp;
            m.hp = 0;
          }
          if (m.mine && m.y < h * 0.12) {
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
      if (!over && afkDue(lastActive, now)) over = "afk";
      shake = settings.shake ? Math.max(0, shake - dt * 18) : 0;
      frames += 1;
      if (now - fpsAt > 500) {
        fps = Math.round((frames * 1000) / (now - fpsAt));
        frames = 0;
        fpsAt = now;
        if (room) room.send("ping", { t: Date.now() });
      }
      if (room && now - sent > 100) {
        room.send("pos", { x: me.x / Math.max(1, w), y: me.y / Math.max(1, h), name: myName, premium });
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
      if (bar) bar.textContent = `${settings.fps ? fps + " fps" : ""}${settings.ping && code ? " · " + pingMs + " ms" : ""}${settings.fps || (settings.ping && code) ? " · " : ""}${mode === "rift" ? "" : ""}` + (mode === "rift"
        ? `You ${Math.ceil(me.hp)} · Nexus ${Math.ceil(nexus)} · Rival ${Math.ceil(enemyNexus)} · ${Math.floor(score)}`
        : `Ore ${ore + bonus} · Wood ${wood} · Planks ${planks} · F craft · click a block to mine`);
      const t = now / 1000;
      (Object.keys(cdsAt) as AbilityId[]).forEach((id) => {
        const el = cds.current[id];
        if (el) el.textContent = t < cdsAt[id] ? (cdsAt[id] - t).toFixed(1) : id.toUpperCase();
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

    function shineName(text: string, x: number, y: number, gold: boolean) {
      pen.font = "700 12px sans-serif";
      pen.textAlign = "center";
      if (gold && !document.documentElement.classList.contains("reduce-motion")) {
        const shift = (Math.sin(performance.now() / 280) + 1) / 2;
        pen.fillStyle = shift > 0.5 ? "#fff6c8" : "#f0b232";
      } else pen.fillStyle = gold ? "#f0b232" : "#fff";
      pen.fillText(text, x, y);
      pen.textAlign = "left";
    }
    function drawRift() {
      pen.fillStyle = "rgba(16,185,129,.18)";
      pen.fillRect(w * 0.28, 24, w * 0.44, h - 48);
      pen.strokeStyle = "rgba(255,255,255,.15)";
      pen.strokeRect(w * 0.28, 24, w * 0.44, h - 48);
      crystal(w * 0.5, 46, "#f87171", enemyNexus / 220);
      crystal(w * 0.5, h - 36, color, nexus / 220);
      for (const p of peers) {
        blob(p.x * w, p.y * h, p.premium ? "#f0b232" : "#e2e8f0", 14);
        shineName(p.name, p.x * w, p.y * h - 18, p.premium);
      }
      for (const m of minions) blob(m.x, m.y, m.mine ? color : enemy, 8);
      blob(foe.x, foe.y, enemy, 16);
      if (palette) {
        pen.fillStyle = "#fff";
        pen.font = "700 11px sans-serif";
        pen.fillText("You", me.x + 18, me.y);
        pen.fillText("Foe", foe.x + 18, foe.y);
      }
      blob(me.x, me.y, color, 16);
      shineName(myName || "You", me.x, me.y - 22, premium);
      pen.strokeStyle = color;
      pen.beginPath();
      pen.moveTo(me.x, me.y);
      pen.lineTo(me.x + Math.cos(me.aim) * 28, me.y + Math.sin(me.aim) * 28);
      pen.stroke();
      for (const b of bolts) blob(b.x, b.y, b.hue, 5);
      pen.fillStyle = "#fff";
      pen.font = "12px sans-serif";
      for (const f of floats) pen.fillText(f.t, f.x, f.y);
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
      pen.save();
      pen.translate(x, y);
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
      cv.removeEventListener("pointerdown", pointer);
      cv.removeEventListener("contextmenu", blockMenu);
      room?.leave();
      onSave({ ore, wood, planks });
    };
    // The match reads the save once when the field mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  return (
    <div className="relative min-h-0 flex-1">
      <canvas ref={canvas} className="absolute inset-0 h-full w-full touch-none" />
      {link !== "live" && (
        <div className="absolute inset-0 z-20 grid content-center justify-items-center gap-3 bg-black/75 p-6 text-center">
          <p className="text-lg font-black">{link === "offline" ? "Internet connection lost" : "Reconnecting to the match"}</p>
          <button type="button" onClick={() => reconnectNow()} className="rounded-full bg-white px-5 py-2 font-black text-black">Reconnect</button>
          <button type="button" onClick={onRejoin} className="rounded-full bg-white/15 px-5 py-2 font-bold">Rejoin</button>
        </div>
      )}
      <div ref={hud} className="game-hud pointer-events-none absolute top-2 left-3 text-xs font-bold text-white/80" />
      {code && meId && (
        <div className="absolute top-8 right-2 z-10 w-64 max-w-[70%]">
          <VoiceChat code={code} meId={meId} name={myName || "Player"} />
        </div>
      )}
      <div className="absolute right-2 bottom-3 flex gap-2" style={{ marginBottom: "env(safe-area-inset-bottom)" }}>
        {(["q", "w", "e", "r"] as AbilityId[]).map((id) => (
          <button key={id} type="button" onClick={() => api.current.cast(id)} className="grid size-14 place-items-center rounded-2xl bg-black/55 text-sm font-black ring-1 ring-white/20 sm:size-16" aria-label={ABILITIES[id].name}>
            <span ref={(el) => { cds.current[id] = el; }}>{id.toUpperCase()}</span>
          </button>
        ))}
      </div>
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
      style={{ marginBottom: "env(safe-area-inset-bottom)", touchAction: "none" }}
      onPointerDown={drag}
      onPointerMove={(e) => e.buttons && drag(e)}
      onPointerUp={onEnd}
      onPointerCancel={onEnd}
    />
  );
}
