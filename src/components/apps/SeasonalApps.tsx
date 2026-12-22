"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarCheck2, Download, Frame, Gift, PartyPopper, Sparkles, Trophy } from "lucide-react";
import { toast, useApp } from "@/store/app";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import AppFrame from "./AppFrame";
import { box, btn, btnGhost, CopyBtn, field, label, uid, useStored } from "./pro/kit";
import { countdownParts, countdownText, fireworkShell, giftRoomState, newYearTime, buildWrapped, checkIn, newResolution, parseResolutions, resolutionProgress, type Resolution, type WrappedStats } from "@/lib/seasonal23";
import { dayKey } from "@/lib/activityStreak";
import { readActivityStreak } from "@/lib/activityStreak";
import { loadMyGifts } from "@/lib/giftsClient";

type P = { onBack: () => void; mobile?: boolean };

function useNow(stepMs = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), stepMs);
    return () => clearInterval(t);
  }, [stepMs]);
  return now;
}

// ─────────────────────── Christmas Eve gift room ────────────────────────────

export function GiftRoomApp({ onBack, mobile }: P) {
  const me = useApp((s) => s.userId);
  const now = useNow();
  const state = giftRoomState(now);
  const parts = countdownParts(state.opensAt, now);
  const [claimed, setClaimed] = useState(0);
  const [wishes, setWishes] = useStored<string[]>("giftroom.wishes", []);
  const [wish, setWish] = useState("");
  useEffect(() => {
    if (!me) return;
    void loadMyGifts(me).then((g) => setClaimed(g.state.claims.length)).catch(() => undefined);
  }, [me]);
  const phaseText = {
    waiting: "The room is decorated and locked. The big doors open on Christmas Eve at 18:00 — come back for the countdown finale.",
    eve: "It's Christmas Eve! The doors open at 18:00 sharp. Wishes on the wall, hot chocolate in hand…",
    open: "🎄 The gift doors are OPEN. Head to Christmas Gifts and open today's door — Merry Christmas!",
    after: "The room is packed away until next December. Thanks for spending Christmas on Nexus!",
  }[state.phase];
  return (
    <AppFrame title="Christmas Eve gift room" Icon={Gift} mobile={mobile} onBack={onBack}>
      <div className={cn(box, "text-center")} style={{ background: "linear-gradient(160deg, rgba(230,57,80,.18), rgba(20,120,60,.14))" }}>
        <div className="text-5xl">🎄</div>
        <p className="mt-2 text-2xl font-black">{state.phase === "open" ? "Doors open!" : state.phase === "after" ? "See you next year" : countdownText(parts)}</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-sub">{phaseText}</p>
        <p className="mt-2 text-sm">You've opened <b>{claimed}</b> gift doors so far this December.</p>
        {state.phase === "open" && <p className="mt-2 text-sm font-bold">Apps → Christmas Gifts 🎁</p>}
      </div>
      <div className={box}>
        <p className="text-sm font-bold">🧦 The wish wall</p>
        <p className="text-xs text-sub">Leave a wish for the room (saved on this device).</p>
        <div className="mt-2 flex gap-2">
          <input value={wish} onChange={(e) => setWish(e.target.value)} maxLength={120} placeholder="I wish for…" className={field} />
          <button className={btn} onClick={() => { if (wish.trim()) { setWishes([wish.trim(), ...wishes].slice(0, 30)); setWish(""); } }}>Pin it</button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {wishes.length === 0 && <span className="text-sm text-sub">No wishes yet — pin the first one.</span>}
          {wishes.map((w, i) => <span key={i} className="rounded-full bg-black/25 px-3 py-1.5 text-sm">🎁 {w}</span>)}
        </div>
      </div>
    </AppFrame>
  );
}

// ────────────────────────── holiday photo frames ────────────────────────────

const FRAMES = [
  { id: "lights", name: "Christmas lights", emoji: "🎄", ring: "#e63950", accent: "#ffd166" },
  { id: "snow", name: "Snowfall", emoji: "❄️", ring: "#bfe6ff", accent: "#ffffff" },
  { id: "gold", name: "New Year gold", emoji: "🥂", ring: "#f5c542", accent: "#ffe9a8" },
  { id: "candy", name: "Candy cane", emoji: "🍬", ring: "#ff5d73", accent: "#ffffff" },
] as const;

export function PhotoFrameApp({ onBack, mobile }: P) {
  const [frameId, setFrameId] = useState<(typeof FRAMES)[number]["id"]>("lights");
  const [caption, setCaption] = useState("Merry Christmas 🎄");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const frame = FRAMES.find((f) => f.id === frameId) ?? FRAMES[0];

  const draw = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const S = canvas.width;
    ctx.fillStyle = "#101018";
    ctx.fillRect(0, 0, S, S);
    const img = imgRef.current;
    if (img) {
      const scale = Math.max(S / img.width, S / img.height);
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, (S - w) / 2, (S - h) / 2, w, h);
    } else {
      ctx.fillStyle = "#23233a";
      ctx.fillRect(60, 60, S - 120, S - 120);
      ctx.fillStyle = "#8a87a8";
      ctx.font = "600 28px system-ui";
      ctx.textAlign = "center";
      ctx.fillText("Pick a photo below", S / 2, S / 2);
      ctx.textAlign = "left";
    }
    // border ring + corner bulbs
    ctx.strokeStyle = frame.ring;
    ctx.lineWidth = 26;
    ctx.strokeRect(13, 13, S - 26, S - 26);
    const bulbs = 14;
    for (let i = 0; i <= bulbs; i++) {
      const t = i / bulbs;
      ctx.fillStyle = i % 2 ? frame.accent : frame.ring;
      for (const [x, y] of [[t * S, 14], [t * S, S - 14], [14, t * S], [S - 14, t * S]] as const) {
        ctx.beginPath();
        ctx.arc(x, y, 9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = "rgba(0,0,0,.55)";
    ctx.fillRect(0, S - 92, S, 92);
    ctx.fillStyle = "#fff";
    ctx.font = "800 36px system-ui, sans-serif";
    ctx.fillText(`${frame.emoji} ${caption}`.slice(0, 40), 32, S - 36);
  };

  useEffect(draw, [frameId, caption]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = (file: File) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      draw();
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };
  const download = () => {
    draw();
    const a = document.createElement("a");
    a.href = canvasRef.current?.toDataURL("image/png") ?? "";
    a.download = "nexus-holiday-frame.png";
    a.click();
  };
  return (
    <AppFrame title="Holiday photo frames" Icon={Frame} mobile={mobile} onBack={onBack}>
      <div className={box}>
        <span className={label}>Your photo</span>
        <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) load(f); }} className="text-sm text-sub" />
        <span className={cn(label, "mt-4")}>Frame</span>
        <div className="flex flex-wrap gap-2">
          {FRAMES.map((f) => (
            <button key={f.id} onClick={() => setFrameId(f.id)} className={cn("rounded-full px-3 py-1.5 text-xs font-bold ring-1", frameId === f.id ? "bg-accent/25 ring-accent" : "bg-black/25 ring-white/10")}>{f.emoji} {f.name}</button>
          ))}
        </div>
        <span className={cn(label, "mt-4")}>Caption</span>
        <input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={40} className={field} />
      </div>
      <div className={box}>
        <canvas ref={canvasRef} width={900} height={900} className="w-full rounded-xl" />
        <button onClick={download} className={cn(btn, "mt-3")}><Download className="mr-1 inline size-4" />Download PNG</button>
      </div>
    </AppFrame>
  );
}

// ─────────────────────── New Year fireworks + theme ─────────────────────────

export function FireworksApp({ onBack, mobile }: P) {
  const now = useNow(250);
  const target = newYearTime(now.getFullYear());
  const parts = countdownParts(target, now);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [burst, setBurst] = useState(0);
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const shell = fireworkShell(burst);
    const W = canvas.width;
    const H = canvas.height;
    ctx.fillStyle = "#05060f";
    ctx.fillRect(0, 0, W, H);
    // stars
    ctx.fillStyle = "rgba(255,255,255,.7)";
    for (let i = 0; i < 60; i++) ctx.fillRect((i * 137) % W, (i * 89) % (H * 0.7), 2, 2);
    const cx = shell.x * W;
    const cy = H * (1 - shell.power) * 0.7 + 40;
    const R = 90 + (burst % 4) * 22;
    const rays = shell.ring ? 28 : 18;
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * Math.PI * 2;
      const r = shell.ring ? R : R * (0.45 + ((i * 31) % 55) / 100);
      ctx.strokeStyle = `hsl(${shell.hue} 95% 65%)`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      ctx.stroke();
      ctx.fillStyle = `hsl(${shell.hue} 95% 75%)`;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#fff";
    ctx.font = "800 30px system-ui";
    ctx.textAlign = "center";
    ctx.fillText(parts.past ? "🎆 Happy New Year!" : `New Year in ${countdownText(parts)}`, W / 2, H - 28);
    ctx.textAlign = "left";
  }, [burst, parts]);
  return (
    <AppFrame title="New Year fireworks" Icon={PartyPopper} mobile={mobile} onBack={onBack}>
      <div className={box}>
        <p className="text-center text-3xl font-black">{parts.past ? "🎆 Happy New Year!" : countdownText(parts)}</p>
        <p className="mt-1 text-center text-sm text-sub">until {target.toLocaleString()} — the Nexus New Year theme (fireworks + gold accents) switches on automatically for the countdown week in Appearance settings.</p>
        <canvas ref={canvasRef} width={900} height={520} className="mt-3 w-full rounded-xl" />
        <div className="mt-3 text-center">
          <button onClick={() => setBurst((b) => b + 1)} className={btn}>🎆 Launch another</button>
        </div>
      </div>
      <div className={box}>
        <p className="text-sm font-bold">Make it yours</p>
        <p className="mt-1 text-sm text-sub">Want the fireworks theme early? Settings → Appearance → pick the gold/New Year accent and turn Snow FX up — the countdown pill on Home tracks the same clock.</p>
      </div>
    </AppFrame>
  );
}

// ─────────────────────────────── Nexus Wrapped ──────────────────────────────

export function WrappedApp({ onBack, mobile }: P) {
  const me = useApp((s) => s.userId);
  const profile = useApp((s) => (s.userId ? s.profiles[s.userId] : undefined));
  const [stats, setStats] = useState<WrappedStats | null>(null);
  useEffect(() => {
    if (!me) return;
    let dead = false;
    void (async () => {
      const [scores, msgs, gifts] = await Promise.all([
        supabase.from("game_scores").select("game, score").eq("user_id", me).limit(2000),
        supabase.from("messages").select("id", { count: "exact", head: true }).eq("author_id", me),
        loadMyGifts(me).catch(() => null),
      ]);
      if (dead) return;
      const rows = (scores.data ?? []) as { game: string; score: number }[];
      let topGame: string | null = null;
      let topScore: number | null = null;
      for (const r of rows) if (topScore === null || r.score > topScore) { topScore = r.score; topGame = r.game; }
      const created = profile?.created_at ? Date.parse(profile.created_at) : NaN;
      setStats({
        username: profile?.username ?? "you",
        accountDays: Number.isFinite(created) ? Math.max(0, Math.floor((Date.now() - created) / 86400_000)) : 0,
        messagesSent: typeof msgs.count === "number" ? msgs.count : null,
        gamesPlayed: rows.length,
        topGame,
        topScore,
        giftsClaimed: gifts?.state.claims.length ?? 0,
        streakLongest: readActivityStreak().longest,
        statusesPosted: null,
        creationsMade: null,
      });
    })();
    return () => { dead = true; };
  }, [me, profile?.created_at, profile?.username]);
  const card = useMemo(() => (stats ? buildWrapped(stats) : null), [stats]);
  return (
    <AppFrame title="2026 Nexus Wrapped" Icon={Sparkles} mobile={mobile} onBack={onBack}>
      {!card ? (
        <div className={box}><p className="text-sm text-sub">Wrapping your year…</p></div>
      ) : (
        <>
          <div className={cn(box, "text-center")} style={{ background: "linear-gradient(150deg, rgba(124,108,255,.35), rgba(230,57,80,.25) 55%, rgba(20,160,90,.25))" }}>
            <p className="text-xs font-black uppercase tracking-widest text-sub">Nexus Wrapped · 2026</p>
            <p className="mt-1 text-3xl font-black">{card.headline}</p>
            <div className="mx-auto mt-4 grid max-w-md grid-cols-2 gap-2 text-left">
              {card.lines.map((l) => (
                <div key={l.label} className="rounded-xl bg-black/30 px-3 py-2">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-sub">{l.label}</p>
                  <p className="truncate text-lg font-black">{l.value}</p>
                </div>
              ))}
            </div>
          </div>
          <div className={box}>
            <div className="flex items-center gap-2"><span className="text-sm font-bold">Share your Wrapped</span><CopyBtn text={card.shareText} className={cn(btnGhost, "ml-auto")}>Copy card text</CopyBtn></div>
            <pre className="mt-2 whitespace-pre-wrap rounded-xl bg-black/30 p-3 text-sm">{card.shareText}</pre>
            <p className="mt-2 text-xs text-sub">Counts come from your real Nexus data (games, gifts, messages, streak). Anything Nexus can't count yet is left out — never made up.</p>
          </div>
        </>
      )}
    </AppFrame>
  );
}

// ───────────────────────────── resolutions board ────────────────────────────

const RES_KEY = "nexus.resolutions.v1";

export function ResolutionsApp({ onBack, mobile }: P) {
  const [items, setItems] = useState<Resolution[]>(() => {
    try { return parseResolutions(localStorage.getItem(RES_KEY)); } catch { return []; }
  });
  const [draft, setDraft] = useState("");
  const today = dayKey(new Date());
  const save = (next: Resolution[]) => {
    setItems(next);
    try { localStorage.setItem(RES_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  };
  return (
    <AppFrame title="Resolutions board" Icon={CalendarCheck2} mobile={mobile} onBack={onBack}>
      <div className={box}>
        <p className="flex items-center gap-2 text-sm font-bold"><Trophy className="size-4 text-amber-300" /> 2027 resolutions — check in daily, keep the streak</p>
        <div className="mt-3 flex gap-2">
          <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={140} placeholder="e.g. Release one song a month" className={field} />
          <button className={btn} onClick={() => { if (draft.trim()) { save([newResolution(uid(), draft, Date.now()), ...items]); setDraft(""); } }}>Add</button>
        </div>
      </div>
      {items.length === 0 && <div className={box}><p className="text-sm text-sub">No resolutions yet. Add your first one above — small and daily beats big and never.</p></div>}
      {items.map((r) => {
        const p = resolutionProgress(r, new Date());
        const doneToday = r.checkins.includes(today);
        return (
          <div key={r.id} className={box}>
            <div className="flex items-start gap-2">
              <p className="min-w-0 flex-1 font-semibold">{r.text}</p>
              <button onClick={() => save(items.filter((x) => x.id !== r.id))} className="text-xs text-sub hover:text-rose-300">Remove</button>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/30">
              <div className="h-full rounded-full bg-emerald-400" style={{ width: `${p.pct}%` }} />
            </div>
            <div className="mt-2 flex items-center gap-3 text-xs text-sub">
              <span>{p.daysActive}/{p.totalDays} days ({p.pct}%)</span>
              <span>🔥 streak {p.streakNow} · best {r.streak.longest}</span>
              <button disabled={doneToday} onClick={() => { save(items.map((x) => (x.id === r.id ? checkIn(x, today) : x))); toast("Checked in — streak kept 🔥", "success"); }} className={cn("ml-auto rounded-full px-3 py-1.5 font-bold", doneToday ? "bg-black/25 text-sub" : "bg-emerald-500 text-white")}>
                {doneToday ? "Done today ✓" : "Check in today"}
              </button>
            </div>
          </div>
        );
      })}
    </AppFrame>
  );
}
