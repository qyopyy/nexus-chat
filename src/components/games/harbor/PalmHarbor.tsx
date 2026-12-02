"use client";

// Palm Harbor — original on-foot and driving city. Not affiliated with any Rockstar game.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { useParty } from "@/lib/party";
import { useApp } from "@/store/app";
import {
  BEACONS, CARS, CITY_H, CITY_W, LOOKS, blocked, carOf, emptySave, levelOf, makeCity, nearTile,
  type CarId, type Look, type Save, type Tile,
} from "./city";

const KEY = "nx.harbor";
const COLORS: Record<Tile, string> = {
  water: "#0e4a6e",
  sand: "#e7c27a",
  grass: "#166534",
  road: "#334155",
  build: "#1e293b",
  house: "#9a3412",
  garage: "#3f3f46",
  palm: "#14532d",
};

function loadSave(): Save {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Save> | null;
    const base = emptySave();
    if (!raw) return base;
    const owned = (Array.isArray(raw.owned) ? raw.owned : base.owned).filter((id): id is CarId => CARS.some((c) => c.id === id));
    return {
      xp: Math.max(0, Number(raw.xp) || 0),
      cash: Math.max(0, Number(raw.cash) || 0),
      look: { ...base.look, ...(raw.look ?? {}) },
      owned: owned.includes("harbor") ? owned : ["harbor", ...owned],
      car: owned.includes(raw.car as CarId) ? (raw.car as CarId) : "harbor",
    };
  } catch {
    return emptySave();
  }
}

export default function PalmHarbor({ onBack }: { onBack: () => void; mobile?: boolean }) {
  const [save, setSave] = useState<Save>(emptySave);
  const [play, setPlay] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => setSave(loadSave()), []);
  const commit = (next: Save) => {
    setSave(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* private mode */
    }
  };
  if (!play) {
    return (
      <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-[#071018] text-white">
        <header className="flex items-center gap-2 px-3 py-2">
          <button type="button" onClick={onBack} className="grid size-9 place-items-center rounded-full bg-white/10" aria-label="Back"><ArrowLeft className="size-5" /></button>
          <div className="text-sm font-black">PALM HARBOR</div>
        </header>
        <div className="mx-auto flex w-full max-w-lg flex-col gap-3 p-4">
          <p className="text-sm text-white/70">An original coastal city. Walk, drive the cars you own, open the map, and step into your house and garage. A Nexus Party puts friends on the same streets. This is not Grand Theft Auto.</p>
          <div className="rounded-2xl bg-white/10 p-3 text-sm">
            <div>Level {levelOf(save.xp)}</div>
            <div className="text-white/60">{save.cash} cash · {save.owned.length} cars</div>
          </div>
          <LookForm look={save.look} set={(look) => commit({ ...save, look })} />
          <button type="button" onClick={() => setPlay(true)} className="rounded-2xl bg-cyan-300 py-3 font-black text-black">Enter the city</button>
          {note && <p className="text-xs text-amber-200">{note}</p>}
        </div>
      </div>
    );
  }
  return <City save={save} commit={commit} onExit={() => setPlay(false)} say={setNote} />;
}

function LookForm({ look, set }: { look: Look; set: (l: Look) => void }) {
  return (
    <div className="grid gap-2 rounded-2xl bg-white/10 p-3">
      <div className="text-xs font-bold tracking-wide text-white/50 uppercase">Character</div>
      {(Object.keys(LOOKS) as (keyof Look)[]).map((part) => (
        <div key={part} className="flex items-center gap-2">
          <span className="w-14 text-xs capitalize">{part}</span>
          {LOOKS[part].map((color) => (
            <button key={color} type="button" aria-label={`${part} ${color}`} onClick={() => set({ ...look, [part]: color })} className="size-6 rounded-full ring-2 ring-transparent" style={{ background: color, outline: look[part] === color ? "2px solid white" : undefined }} />
          ))}
        </div>
      ))}
    </div>
  );
}

function City({ save, commit, onExit, say }: { save: Save; commit: (s: Save) => void; onExit: () => void; say: (s: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const saveRef = useRef(save);
  saveRef.current = save;
  const commitRef = useRef(commit);
  commitRef.current = commit;
  const room = useParty((s) => s.room);
  const me = useApp((s) => s.userId ?? "guest");
  const name = useApp((s) => (s.userId ? s.profiles[s.userId]?.display_name : "You") ?? "You");
  const [mapOpen, setMapOpen] = useState(false);
  const [house, setHouse] = useState(false);
  const [garage, setGarage] = useState(false);
  const pos = useRef({ x: 16.5, y: 19.5 });

  useEffect(() => {
    const cv0 = canvas.current;
    if (!cv0) return;
    const cv: HTMLCanvasElement = cv0;
    const pen0 = cv.getContext("2d");
    if (!pen0) return;
    const pen: CanvasRenderingContext2D = pen0;
    const city = makeCity();
    const keys = new Set<string>();
    let driving = false;
    let px = 16.5;
    let py = 19.5;
    let ang = -Math.PI / 2;
    const taken = new Set<number>();
    const peers = new Map<string, { x: number; y: number; name: string; color: string }>();
    let raf = 0;
    let last = performance.now();
    let sent = 0;
    const stick = { x: 0, y: 0 };
    const fit = () => {
      const r = cv.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.max(1, Math.floor(r.width * dpr));
      cv.height = Math.max(1, Math.floor(r.height * dpr));
    };
    fit();
    window.addEventListener("resize", fit);
    const down = (e: KeyboardEvent) => keys.add(e.key.toLowerCase());
    const up = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "e") interact();
      if (e.key.toLowerCase() === "m") setMapOpen((v) => !v);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("keydown", onKey);
    const onPos = (p: Record<string, unknown> & { from: string }) => {
      peers.set(p.from, { x: Number(p.x), y: Number(p.y), name: String(p.name ?? "Friend"), color: String(p.color ?? "#fff") });
    };
    room?.on("pos", onPos);

    function interact() {
      const s = saveRef.current;
      if (driving) {
        driving = false;
        return;
      }
      if (nearTile(city, px, py, "garage")) setGarage(true);
      else if (nearTile(city, px, py, "house")) setHouse(true);
    }

    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const speed = driving ? carOf(saveRef.current.car).speed : 2.4;
      let mx = (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("a") || keys.has("arrowleft") ? 1 : 0) + stick.x;
      let my = (keys.has("s") || keys.has("arrowdown") ? 1 : 0) - (keys.has("w") || keys.has("arrowup") ? 1 : 0) + stick.y;
      const len = Math.hypot(mx, my) || 1;
      mx /= len;
      my /= len;
      if (mx || my) {
        const nx = px + mx * speed * dt;
        const ny = py + my * speed * dt;
        if (!blocked(city, nx, py)) px = nx;
        if (!blocked(city, px, ny)) py = ny;
        ang = Math.atan2(my, mx);
        const s = saveRef.current;
        const next = { ...s, xp: s.xp + dt * (driving ? 6 : 2), cash: s.cash };
        if (Math.floor(next.xp) !== Math.floor(s.xp)) commitRef.current(next);
        else saveRef.current = next;
      }
      BEACONS.forEach((b, i) => {
        if (taken.has(i) || Math.hypot(px - b.x, py - b.y) > 0.7) return;
        taken.add(i);
        const s = saveRef.current;
        commitRef.current({ ...s, cash: s.cash + 40, xp: s.xp + 15 });
        window.setTimeout(() => taken.delete(i), 20000);
      });
      pos.current = { x: px, y: py };
      if (room && now - sent > 120) {
        room.send("pos", { x: px, y: py, name, color: saveRef.current.look.shirt });
        sent = now;
      }
      draw();
      raf = requestAnimationFrame(step);
    };

    function draw() {
      const w = cv.width;
      const h = cv.height;
      const tile = Math.max(18, Math.min(w, h) / 14);
      const ox = w / 2 - px * tile;
      const oy = h / 2 - py * tile;
      pen.fillStyle = "#082f49";
      pen.fillRect(0, 0, w, h);
      for (let y = 0; y < CITY_H; y++) {
        for (let x = 0; x < CITY_W; x++) {
          const t = city[y * CITY_W + x];
          pen.fillStyle = COLORS[t];
          pen.fillRect(ox + x * tile, oy + y * tile, tile + 0.5, tile + 0.5);
          if (t === "build") {
            pen.fillStyle = "#475569";
            pen.fillRect(ox + x * tile + 2, oy + y * tile + 2, tile - 6, tile - 8);
          }
          if (t === "palm") {
            pen.fillStyle = "#84cc16";
            pen.beginPath();
            pen.arc(ox + (x + 0.5) * tile, oy + (y + 0.5) * tile, tile * 0.28, 0, Math.PI * 2);
            pen.fill();
          }
        }
      }
      for (const b of BEACONS) {
        if (taken.has(BEACONS.indexOf(b))) continue;
        pen.fillStyle = "#fde68a";
        pen.beginPath();
        pen.arc(ox + b.x * tile, oy + b.y * tile, 6, 0, Math.PI * 2);
        pen.fill();
      }
      for (const p of peers.values()) blob(ox + p.x * tile, oy + p.y * tile, p.color, p.name);
      blob(w / 2, h / 2, driving ? carOf(saveRef.current.car).color : saveRef.current.look.shirt, driving ? carOf(saveRef.current.car).name : "You");
      pen.save();
      pen.translate(w / 2, h / 2);
      pen.rotate(ang);
      pen.strokeStyle = "#fff";
      pen.beginPath();
      pen.moveTo(0, 0);
      pen.lineTo(14, 0);
      pen.stroke();
      pen.restore();
    }
    function blob(x: number, y: number, color: string, label: string) {
      pen.fillStyle = color;
      pen.beginPath();
      pen.arc(x, y, 8, 0, Math.PI * 2);
      pen.fill();
      pen.fillStyle = "#fff";
      pen.font = "11px sans-serif";
      pen.fillText(label, x + 10, y);
    }
    raf = requestAnimationFrame(step);
    const api = { interact, stick: (x: number, y: number) => { stick.x = x; stick.y = y; } };
    cv.dataset.ready = "1";
    (cv as HTMLCanvasElement & { harbor?: typeof api }).harbor = api;
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", fit);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("keydown", onKey);
    };
  }, [room, me, name]);

  const buy = (id: CarId) => {
    const item = carOf(id);
    if (save.owned.includes(id)) {
      commit({ ...save, car: id });
      setGarage(false);
      return;
    }
    if (save.cash < item.cost) {
      say("Not enough cash. Drive through the gold beacons.");
      return;
    }
    commit({ ...save, cash: save.cash - item.cost, owned: [...save.owned, id], car: id });
    setGarage(false);
  };

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-[#071018] text-white">
      <header className="flex items-center gap-2 px-3 py-2">
        <button type="button" onClick={onExit} className="grid size-9 place-items-center rounded-full bg-white/10" aria-label="Back"><ArrowLeft className="size-5" /></button>
        <div className="min-w-0 flex-1 text-xs">Level {levelOf(save.xp)} · {save.cash} cash · {carOf(save.car).name}</div>
        <button type="button" onClick={() => setMapOpen(true)} className="rounded-full bg-white/15 px-3 py-1 text-xs font-bold">Map</button>
      </header>
      <canvas ref={canvas} className="min-h-0 w-full flex-1 touch-none" />
      <div className="flex gap-2 p-3">
        <button type="button" onClick={() => (canvas.current as HTMLCanvasElement & { harbor?: { interact: () => void } })?.harbor?.interact()} className="rounded-full bg-white px-4 py-2 text-sm font-bold text-black">Enter / exit</button>
        <p className="self-center text-[11px] text-white/50">WASD or arrows. E at the house or garage. M opens the map. Phone: drag the stick.</p>
      </div>
      <Stick onMove={(x, y) => (canvas.current as HTMLCanvasElement & { harbor?: { stick: (x: number, y: number) => void } })?.harbor?.stick(x, y)} />
      {mapOpen && <CityMap city={makeCity()} x={pos.current.x} y={pos.current.y} onClose={() => setMapOpen(false)} />}
      {house && (
        <Sheet title="Your house" onClose={() => setHouse(false)}>
          <p className="text-sm text-white/70">Level {levelOf(save.xp)}. Cash waits here with your clothes.</p>
          <LookForm look={save.look} set={(look) => commit({ ...save, look })} />
        </Sheet>
      )}
      {garage && (
        <Sheet title="Garage" onClose={() => setGarage(false)}>
          {CARS.map((c) => (
            <button key={c.id} type="button" onClick={() => buy(c.id)} className="flex items-center justify-between rounded-xl bg-white/10 px-3 py-2 text-left">
              <span><b>{c.name}</b><span className="block text-xs text-white/50">{c.speed.toFixed(1)} speed</span></span>
              <span className="text-xs font-bold">{save.owned.includes(c.id) ? (save.car === c.id ? "Driving" : "Take") : `${c.cost} cash`}</span>
            </button>
          ))}
        </Sheet>
      )}
    </div>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="absolute inset-0 z-20 grid content-end bg-black/50 p-4">
      <div className="mx-auto flex w-full max-w-md flex-col gap-2 rounded-3xl bg-[#0c1220] p-4">
        <div className="flex items-center justify-between"><h2 className="font-black">{title}</h2><button type="button" onClick={onClose} className="text-sm">Close</button></div>
        {children}
      </div>
    </div>
  );
}

function CityMap({ city, x, y, onClose }: { city: Tile[]; x: number; y: number; onClose: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    const pen = cv?.getContext("2d");
    if (!cv || !pen) return;
    cv.width = 360;
    cv.height = 360;
    const s = 360 / CITY_W;
    for (let i = 0; i < city.length; i++) {
      pen.fillStyle = COLORS[city[i]];
      pen.fillRect((i % CITY_W) * s, Math.floor(i / CITY_W) * s, s + 0.5, s + 0.5);
    }
    pen.fillStyle = "#fff";
    pen.beginPath();
    pen.arc(x * s, y * s, 4, 0, Math.PI * 2);
    pen.fill();
  }, [city, x, y]);
  return (
    <div className="absolute inset-0 z-20 grid place-items-center bg-black/70 p-4">
      <div className="rounded-3xl bg-[#0c1220] p-3">
        <div className="mb-2 flex items-center justify-between"><h2 className="font-black">Palm Harbor</h2><button type="button" onClick={onClose}>Close</button></div>
        <canvas ref={ref} className="h-72 w-72" />
        <p className="mt-2 text-[11px] text-white/50">White dot is you. Orange roof is the house, grey is the garage.</p>
      </div>
    </div>
  );
}

function Stick({ onMove }: { onMove: (x: number, y: number) => void }) {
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
    <div ref={ref} className="absolute bottom-16 left-4 size-24 rounded-full bg-white/10 ring-1 ring-white/20 md:hidden" style={{ touchAction: "none" }} onPointerDown={drag} onPointerMove={(e) => e.buttons && drag(e)} onPointerUp={() => onMove(0, 0)} onPointerCancel={() => onMove(0, 0)} />
  );
}
