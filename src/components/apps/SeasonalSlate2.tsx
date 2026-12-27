"use client";

/**
 * Seasonal slate part 2 (2026-12-23) — Christmas Photo Wall, Secret
 * Santa Reveal Room, New Year Countdown Party Room, 2027 Vision Board
 * and the Sticker Pack Maker (called the Winter Sticker Pack Maker until 1.107.0). Everything is device-local and
 * labelled as such; nothing here syncs between phones.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Camera, Copy, Gift, ImageDown, PartyPopper, Plus, Sparkles, Sticker as StickerIcon, Trash2 } from "lucide-react";
import AppFrame from "./AppFrame";
import { toast, useApp } from "@/store/app";
import { cn } from "@/lib/utils";
import { saveBlob } from "@/lib/saveFile";
import { wrapText } from "@/lib/thankYou";
import { FRAME_STYLES, columnsForWidth, frameStyle, layoutWall, loadWall, photoId, saveWall, WALL_MAX_PHOTOS, type WallFrame, type WallPhoto } from "@/lib/photoWall";
import { countdownTo, createGroup, indexForCode, isRevealed, loadGroups, saveGroups, validateGroupInput, type SantaGroup } from "@/lib/secretSanta";
import { countdownParts, emptyRoom, inviteText, loadRooms, partyId, saveRooms, type PartyRoom } from "@/lib/nyParty";
import { BOARD_MAX, CATEGORY_COLORS, VISION_CATEGORIES, boardToText, emptyCard, loadBoard, moveCard, moveCardTo, saveBoard, visionId, type VisionCard, type VisionCategory } from "@/lib/visionBoard";
import { PACK_MAX_STICKERS, STICKER_FRAMES, emptyPack, frameById, loadPacks, packManifest, savePacks, stickerFileName, stickerId, stickerOutputSize, type Sticker, type StickerFrame, type StickerPack } from "@/lib/stickerPack";
import { creationMessageContent, makeCreation } from "@/lib/creations";
import { myRank } from "@/lib/admin";

type P = { onBack: () => void; mobile?: boolean };
const box = "rounded-2xl bg-side p-4 sm:p-5";
const field = "w-full rounded-xl bg-black/25 px-3 py-2.5 text-base outline-none focus:ring-2 focus:ring-accent/60";
const smallField = "rounded-lg bg-black/25 px-2 py-1.5 text-sm outline-none focus:ring-2 focus:ring-accent/60";
const btn = "rounded-xl bg-accent px-3.5 py-2 text-sm font-semibold text-white active:opacity-80 disabled:opacity-40";
const btnGhost = "rounded-xl bg-black/25 px-3.5 py-2 text-sm font-semibold text-sub hover:text-white active:opacity-80 disabled:opacity-40";

function download(text: string, name: string, type = "text/plain") {
  void saveBlob(new Blob([text], { type }), name);
}

function copyText(text: string, label: string) {
  void navigator.clipboard?.writeText(text);
  toast(label, "success");
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("image failed to load"));
    i.src = src;
  });
}

/** Downscale an uploaded image to a data URL so localStorage can hold it. */
async function fileToDataUrl(file: File, maxDim: number, type: "image/jpeg" | "image/png" = "image/jpeg"): Promise<{ src: string; w: number; h: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImg(url);
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { src: url, w: img.naturalWidth, h: img.naturalHeight };
    ctx.drawImage(img, 0, 0, w, h);
    return { src: canvas.toDataURL(type, 0.85), w, h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  ctx.restore();
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/* ─────────────────── 6 · Christmas Photo Wall ─────────────────────── */

export function PhotoWall({ onBack, mobile }: P) {
  const [photos, setPhotos] = useState<WallPhoto[]>([]);
  const [storageWarn, setStorageWarn] = useState(false);
  const [exporting, setExporting] = useState(false);
  useEffect(() => setPhotos(loadWall()), []);

  const persist = (next: WallPhoto[]) => {
    setPhotos(next);
    setStorageWarn(!saveWall(next));
  };

  const addFiles = async (files: FileList | null) => {
    if (!files) return;
    const added: WallPhoto[] = [];
    for (const f of Array.from(files).slice(0, WALL_MAX_PHOTOS - photos.length)) {
      try {
        const { src, w, h } = await fileToDataUrl(f, 900);
        added.push({ id: photoId(), src, caption: "", frame: "gold", w, h });
      } catch {
        /* skip unreadable file */
      }
    }
    if (added.length) {
      persist([...photos, ...added]);
      toast(`${added.length} photo${added.length === 1 ? "" : "s"} added to the wall`, "success");
    }
  };

  const exportPng = async () => {
    if (photos.length === 0) return;
    setExporting(true);
    try {
      const W = 1200;
      const gap = 24;
      const { placed, height } = layoutWall(photos, W, columnsForWidth(W, 360), gap);
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = height + 84;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = "#17251c";
      ctx.fillRect(0, 0, W, canvas.height);
      ctx.fillStyle = "#f5eeda";
      ctx.font = "800 40px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("🎄 Our Christmas Wall", W / 2, 56);
      for (const p of placed) {
        const st = frameStyle(p.photo.frame);
        const y = p.y + 84;
        ctx.fillStyle = st.border;
        ctx.fillRect(p.x - 8, y - 8, p.w + 16, p.h + 16);
        ctx.fillStyle = st.mat;
        ctx.fillRect(p.x - 3, y - 3, p.w + 6, p.h + 6);
        const img = await loadImg(p.photo.src);
        drawCover(ctx, img, p.x, y, p.w, p.h);
        if (p.photo.caption) {
          ctx.fillStyle = "rgba(0,0,0,0.55)";
          const lines = wrapText(p.photo.caption, 30).slice(0, 2);
          ctx.fillRect(p.x, y + p.h - lines.length * 26 - 10, p.w, lines.length * 26 + 10);
          ctx.fillStyle = "#fff";
          ctx.font = "600 20px system-ui, sans-serif";
          lines.forEach((line, i) => ctx.fillText(line, p.x + p.w / 2, y + p.h - (lines.length - i) * 26 + 16));
        }
      }
      canvas.toBlob((blob) => {
        if (blob) void saveBlob(blob, "christmas-photo-wall.png");
      }, "image/png");
    } finally {
      setExporting(false);
    }
  };

  return (
    <AppFrame title="Christmas Photo Wall" Icon={Camera} iconClass="text-[#e63946]" mobile={mobile} onBack={onBack} wide>
      <div className={cn(box, "space-y-3")}>
        <div className="flex flex-wrap items-center gap-2">
          <label className={cn(btn, "cursor-pointer")}>
            <Plus className="mr-1 inline size-4" /> Add family photos
            <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }} />
          </label>
          <button className={btnGhost} disabled={photos.length === 0 || exporting} onClick={() => void exportPng()}>
            <ImageDown className="mr-1 inline size-4" /> {exporting ? "Rendering…" : "Export wall as one PNG"}
          </button>
          <span className="text-sm text-sub">{photos.length}/{WALL_MAX_PHOTOS} photos</span>
        </div>
        {storageWarn && <p className="text-sm text-amber-300">⚠️ This device's storage is full — the latest changes couldn't be saved. Remove a few photos or export the PNG now.</p>}
        <p className="text-xs text-sub">Photos are downscaled and stored on this device only — the wall doesn't sync. Export the PNG to share it.</p>
      </div>
      {photos.length === 0 ? (
        <div className={cn(box, "py-10 text-center text-sm text-sub")}>Your wall is empty — add the first Christmas photos.</div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((p) => {
            const st = frameStyle(p.frame);
            return (
              <figure key={p.id} className="rounded-xl p-2" style={{ background: st.mat, border: `6px solid ${st.border}` }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.src} alt={p.caption || "Family photo"} className="aspect-[4/3] w-full rounded object-cover" />
                <input
                  value={p.caption}
                  onChange={(e) => persist(photos.map((x) => (x.id === p.id ? { ...x, caption: e.target.value } : x)))}
                  placeholder="Caption…"
                  className="mt-2 w-full rounded bg-black/10 px-2 py-1 text-sm text-neutral-800 outline-none"
                />
                <div className="mt-1.5 flex items-center gap-1.5">
                  <select
                    value={p.frame}
                    onChange={(e) => persist(photos.map((x) => (x.id === p.id ? { ...x, frame: e.target.value as WallFrame } : x)))}
                    className="min-w-0 flex-1 rounded bg-black/10 px-1.5 py-1 text-xs text-neutral-800"
                    aria-label="Frame style"
                  >
                    {FRAME_STYLES.map((f) => (
                      <option key={f.id} value={f.id}>{f.name}</option>
                    ))}
                  </select>
                  <button onClick={() => persist(photos.filter((x) => x.id !== p.id))} className="grid size-7 place-items-center rounded-full text-neutral-500 hover:bg-black/10" aria-label="Remove photo">
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </figure>
            );
          })}
        </div>
      )}
    </AppFrame>
  );
}

/* ────────────────── 7 · Secret Santa Reveal Room ──────────────────── */

export function SecretSantaRoom({ onBack, mobile }: P) {
  const [groups, setGroups] = useState<SantaGroup[]>([]);
  const [name, setName] = useState("Family Secret Santa");
  const [namesText, setNamesText] = useState("");
  const [revealLocal, setRevealLocal] = useState(() => {
    const d = new Date(2026, 11, 25, 9, 0);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  });
  const [codeInput, setCodeInput] = useState<Record<string, string>>({});
  const [revealedFor, setRevealedFor] = useState<Record<string, number>>({});
  const [organiser, setOrganiser] = useState<Record<string, boolean>>({});
  const [, setTick] = useState(0);
  useEffect(() => setGroups(loadGroups()), []);
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const create = () => {
    const people = namesText.split("\n").map((s) => s.trim()).filter(Boolean);
    const issues = validateGroupInput(name, people);
    if (issues.length) {
      toast(issues[0], "error");
      return;
    }
    const revealAt = new Date(revealLocal).getTime();
    if (!Number.isFinite(revealAt)) {
      toast("Pick a reveal date and time", "error");
      return;
    }
    const g = createGroup(name, people, revealAt);
    if (!g) {
      toast("Could not create the group", "error");
      return;
    }
    const all = [g, ...groups];
    setGroups(all);
    saveGroups(all);
    setNamesText("");
    toast("Group drawn! Hand each person their code from the organiser view.", "success");
  };

  const tryReveal = (g: SantaGroup) => {
    const idx = indexForCode(g, codeInput[g.id] ?? "");
    if (idx < 0) {
      toast("That code doesn't match anyone in this group", "error");
      return;
    }
    setRevealedFor((r) => ({ ...r, [g.id]: idx }));
  };

  return (
    <AppFrame title="Secret Santa Reveal Room" Icon={Gift} iconClass="text-[#ffd54f]" mobile={mobile} onBack={onBack} wide>
      <div className={cn(box, "space-y-3")}>
        <div className="font-bold">Create a group & draw</div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold text-sub">Group name<input value={name} onChange={(e) => setName(e.target.value)} className={cn(field, "mt-1")} /></label>
          <label className="text-sm font-semibold text-sub">Reveal at<input type="datetime-local" value={revealLocal} onChange={(e) => setRevealLocal(e.target.value)} className={cn(field, "mt-1")} /></label>
        </div>
        <label className="block text-sm font-semibold text-sub">
          Participants (one per line, at least 3)
          <textarea value={namesText} onChange={(e) => setNamesText(e.target.value)} rows={4} className={cn(field, "mt-1")} placeholder={"Anna\nBen\nCleo\nDavid"} />
        </label>
        <button className={btn} onClick={create}>Draw Secret Santa</button>
        <p className="text-xs text-sub">
          ⚠️ Honest scope: the draw, names and codes live on <strong>this device only</strong> — there is no server and no accounts. Whoever holds this device (or opens the organiser view below) can see every assignment, so hand out codes in person and keep the device trusted.
        </p>
      </div>
      {groups.map((g) => {
        const revealed = isRevealed(g);
        const cd = countdownTo(g.revealAt);
        const myIdx = revealedFor[g.id];
        return (
          <div key={g.id} className={cn(box, "space-y-3")}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold">🎅 {g.name}</span>
              <span className="text-sm text-sub">{g.people.length} people · reveal {new Date(g.revealAt).toLocaleString()}</span>
              <button
                className={cn(btnGhost, "ml-auto")}
                aria-label="Delete group"
                onClick={() => {
                  const all = groups.filter((x) => x.id !== g.id);
                  setGroups(all);
                  saveGroups(all);
                }}
              >
                <Trash2 className="size-4" />
              </button>
            </div>
            {!revealed ? (
              <p className="text-lg font-bold tabular-nums">
                🔒 Locked — reveals in {cd.days > 0 ? `${cd.days}d ` : ""}{pad2(cd.hours)}:{pad2(cd.minutes)}:{pad2(cd.seconds)}
              </p>
            ) : (
              <div className="space-y-2">
                <p className="font-semibold text-emerald-300">🎉 The room is open!</p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={codeInput[g.id] ?? ""}
                    onChange={(e) => setCodeInput((c) => ({ ...c, [g.id]: e.target.value }))}
                    placeholder="Your code, e.g. SNTA-4F8K"
                    className={cn(smallField, "min-w-44 flex-1 uppercase")}
                  />
                  <button className={btn} onClick={() => tryReveal(g)}>Reveal my giftee</button>
                </div>
                {myIdx !== undefined && myIdx >= 0 && (
                  <div className="rounded-xl bg-emerald-500/15 p-3">
                    <p className="text-lg">
                      {g.people[myIdx]}, you're buying for <strong>{g.people[g.assignments[myIdx]]}</strong> 🎁
                    </p>
                    <p className="mt-1 text-sm text-sub">
                      Afterwards, say thanks with the <strong>Thank-You Card Maker</strong> app — find it in the Apps grid (Seasonal section).
                    </p>
                  </div>
                )}
              </div>
            )}
            <label className="flex items-center gap-2 text-sm text-sub">
              <input type="checkbox" checked={!!organiser[g.id]} onChange={(e) => setOrganiser((o) => ({ ...o, [g.id]: e.target.checked }))} className="size-4 accent-[#5865f2]" />
              Organiser view — show everyone's codes & pairs (spoilers!)
            </label>
            {organiser[g.id] && (
              <ul className="space-y-1 rounded-xl bg-black/20 p-3 text-sm">
                {g.people.map((person, i) => (
                  <li key={i} className="flex flex-wrap gap-x-3">
                    <span className="font-semibold">{person}</span>
                    <span className="tabular-nums text-amber-300">{g.codes[i]}</span>
                    <span className="text-sub">→ buys for {g.people[g.assignments[i]]}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
      {groups.length === 0 && <div className={cn(box, "py-8 text-center text-sm text-sub")}>No groups yet — create your first draw above.</div>}
    </AppFrame>
  );
}

/* ──────────────── 8 · New Year Countdown Party Room ───────────────── */

function ConfettiCanvas({ fire, burstKey }: { fire: boolean; burstKey: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!fire) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const W = (canvas.width = canvas.clientWidth || 600);
    const H = (canvas.height = 260);
    const colors = ["#ffd54f", "#ff8a5c", "#69f0ae", "#4fc3f7", "#f48fb1"];
    const parts = Array.from({ length: 140 }, (_, i) => ({
      x: W / 2 + (Math.random() - 0.5) * W * 0.6,
      y: H * 0.7,
      vx: (Math.random() - 0.5) * 9,
      vy: -(6 + Math.random() * 8),
      s: 4 + Math.random() * 5,
      c: colors[i % colors.length],
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.3,
    }));
    let raf = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = (now - start) / 1000;
      ctx.clearRect(0, 0, W, H);
      for (const p of parts) {
        p.vy += 9.8 * 0.016 * 2.2;
        p.x += p.vx;
        p.y += p.vy;
        p.r += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.s / 2, -p.s / 2, p.s, p.s * 0.6);
        ctx.restore();
      }
      if (t < 3) raf = requestAnimationFrame(step);
      else ctx.clearRect(0, 0, W, H);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [fire, burstKey]);
  if (!fire) return null;
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" />;
}

export function NewYearPartyRoom({ onBack, mobile }: P) {
  const [rooms, setRooms] = useState<PartyRoom[]>([]);
  const [curId, setCurId] = useState("");
  const [now, setNow] = useState(() => new Date());
  const [songTitle, setSongTitle] = useState("");
  const [songBy, setSongBy] = useState("");
  const [burstKey, setBurstKey] = useState(0);
  const firedFor = useRef("");
  useEffect(() => {
    const loaded = loadRooms();
    const all = loaded.length ? loaded : [emptyRoom()];
    setRooms(all);
    setCurId(all[0].id);
    if (!loaded.length) saveRooms(all);
  }, []);
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const room = rooms.find((r) => r.id === curId) ?? rooms[0];
  const parts = useMemo(() => countdownParts(now), [now]);
  const reducedMotion = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    if (parts.phase === "midnight" && firedFor.current !== String(parts.targetYear)) {
      firedFor.current = String(parts.targetYear);
      setBurstKey((k) => k + 1);
    }
  }, [parts.phase, parts.targetYear]);

  if (!room) return null;
  const update = (next: PartyRoom) => {
    const all = rooms.map((r) => (r.id === next.id ? next : r));
    setRooms(all);
    saveRooms(all);
  };

  return (
    <AppFrame title="New Year Party Room" Icon={PartyPopper} iconClass="text-[#f48fb1]" mobile={mobile} onBack={onBack} wide>
      <div className={cn(box, "flex flex-wrap items-center gap-2")}>
        <span className="text-sm font-semibold text-sub">Room</span>
        <select value={room.id} onChange={(e) => setCurId(e.target.value)} className={cn(smallField, "min-w-0 flex-1")}>
          {rooms.map((r) => (
            <option key={r.id} value={r.id}>{r.name} · {r.code}</option>
          ))}
        </select>
        <button
          className={btnGhost}
          onClick={() => {
            const r = emptyRoom();
            const all = [r, ...rooms];
            setRooms(all);
            saveRooms(all);
            setCurId(r.id);
          }}
        >
          <Plus className="mr-1 inline size-4" /> New room
        </button>
      </div>
      <div className={cn(box, "relative overflow-hidden text-center")}>
        <ConfettiCanvas fire={parts.phase === "midnight" || burstKey > 0} burstKey={burstKey} />
        {parts.phase === "midnight" ? (
          <>
            <div className="text-5xl font-black">🎉 Happy {parts.targetYear}!</div>
            <p className="mt-2 text-sub">{reducedMotion ? "Confetti animation is off (reduced motion)." : "Confetti time — happy new year!"}</p>
          </>
        ) : (
          <>
            <div className="text-sm font-semibold tracking-widest text-sub">COUNTDOWN TO {parts.targetYear}</div>
            <div className="mt-2 text-5xl font-black tabular-nums sm:text-6xl">
              {parts.days > 0 ? `${parts.days}d ` : ""}{pad2(parts.hours)}:{pad2(parts.minutes)}:{pad2(parts.seconds)}
            </div>
            <p className="mt-2 text-sm text-sub">Midnight in this device's timezone ({Intl.DateTimeFormat().resolvedOptions().timeZone})</p>
          </>
        )}
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <button className={btnGhost} onClick={() => setBurstKey((k) => k + 1)} disabled={reducedMotion}>
            🎊 Test confetti{reducedMotion ? " (off: reduced motion)" : ""}
          </button>
          <button className={btnGhost} onClick={() => copyText(inviteText(room), "Invite text copied")}>
            <Copy className="mr-1 inline size-4" /> Copy invite text
          </button>
        </div>
      </div>
      <div className={cn(box, "space-y-3")}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold">Party playlist</span>
          <span className="rounded-full bg-black/25 px-2.5 py-0.5 text-xs font-bold text-sub">Room label: {room.code}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <input value={songTitle} onChange={(e) => setSongTitle(e.target.value)} placeholder="Song title" className={cn(smallField, "min-w-40 flex-[2]")} />
          <input value={songBy} onChange={(e) => setSongBy(e.target.value)} placeholder="Your name" className={cn(smallField, "min-w-28 flex-1")} />
          <button
            className={btn}
            disabled={!songTitle.trim()}
            onClick={() => {
              update({ ...room, songs: [...room.songs, { id: partyId(), title: songTitle.trim(), addedBy: songBy.trim() }] });
              setSongTitle("");
            }}
          >
            Add
          </button>
        </div>
        <ol className="space-y-1.5">
          {room.songs.map((s, i) => (
            <li key={s.id} className="flex items-center gap-2 rounded-xl bg-black/20 px-3 py-2 text-sm">
              <span className="w-6 text-right font-bold text-sub">{i + 1}.</span>
              <span className="min-w-0 flex-1 truncate">{s.title}{s.addedBy ? <span className="text-sub"> · via {s.addedBy}</span> : null}</span>
              <button onClick={() => update({ ...room, songs: room.songs.filter((x) => x.id !== s.id) })} className="grid size-7 place-items-center rounded-full text-sub hover:bg-black/25" aria-label="Remove song">
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
          {room.songs.length === 0 && <li className="py-2 text-center text-sm text-sub">No songs yet — queue the midnight anthem.</li>}
        </ol>
        <label className="block text-sm font-semibold text-sub">
          Room name
          <input value={room.name} onChange={(e) => update({ ...room, name: e.target.value })} className={cn(field, "mt-1")} />
        </label>
        <p className="text-xs text-sub">Honest note: this is a local room on this device — the party code is a fun label for your invite text, not a sync code. Friends won't see this playlist on their phones (yet).</p>
      </div>
    </AppFrame>
  );
}

/* ───────────────────── 9 · 2027 Vision Board ──────────────────────── */

export function VisionBoard({ onBack, mobile }: P) {
  const [cards, setCards] = useState<VisionCard[]>([]);
  const [draft, setDraft] = useState<VisionCard>(() => emptyCard());
  const [storageWarn, setStorageWarn] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  useEffect(() => setCards(loadBoard()), []);
  const persist = (next: VisionCard[]) => {
    setCards(next);
    setStorageWarn(!saveBoard(next));
  };

  const exportPng = async () => {
    if (cards.length === 0) return;
    setExporting(true);
    try {
      const cols = 3;
      const tileW = 380;
      const tileH = 240;
      const gap = 20;
      const head = 90;
      const rows = Math.ceil(cards.length / cols);
      const canvas = document.createElement("canvas");
      canvas.width = cols * tileW + gap * (cols + 1);
      canvas.height = head + rows * (tileH + gap) + gap;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = "#141824";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#fff";
      ctx.font = "800 42px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("✨ My 2027 Vision Board", canvas.width / 2, 58);
      for (const [i, c] of cards.entries()) {
        const x = gap + (i % cols) * (tileW + gap);
        const y = head + Math.floor(i / cols) * (tileH + gap);
        ctx.fillStyle = "#1e2434";
        ctx.beginPath();
        ctx.roundRect(x, y, tileW, tileH, 16);
        ctx.fill();
        ctx.fillStyle = CATEGORY_COLORS[c.category];
        ctx.beginPath();
        ctx.roundRect(x, y, tileW, 44, [16, 16, 0, 0]);
        ctx.fill();
        ctx.fillStyle = "#10131c";
        ctx.font = "700 20px system-ui, sans-serif";
        ctx.textAlign = "left";
        ctx.fillText(c.category + (c.targetDate ? ` · by ${c.targetDate}` : ""), x + 16, y + 29);
        ctx.fillStyle = "#f2f4f8";
        ctx.font = "600 24px system-ui, sans-serif";
        let ty = y + 84;
        if (c.image) {
          try {
            const img = await loadImg(c.image);
            drawCover(ctx, img, x + 16, y + 60, tileW - 32, 84);
            ty = y + 176;
          } catch {
            /* image unreadable — text only */
          }
        }
        for (const line of wrapText(c.text, 26).slice(0, 4)) {
          ctx.fillText(line, x + 16, ty);
          ty += 30;
        }
      }
      canvas.toBlob((blob) => {
        if (blob) void saveBlob(blob, "2027-vision-board.png");
      }, "image/png");
    } finally {
      setExporting(false);
    }
  };

  return (
    <AppFrame title="2027 Vision Board" Icon={Sparkles} iconClass="text-[#ffd54f]" mobile={mobile} onBack={onBack} wide>
      <div className={cn(box, "space-y-3")}>
        <div className="font-bold">Pin a vision</div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold text-sub sm:col-span-2">
            In one sentence — what does it look like when it's real?
            <input value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} className={cn(field, "mt-1")} placeholder="My album is out and strangers sing the hook back" />
          </label>
          <label className="text-sm font-semibold text-sub">
            Category
            <select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as VisionCategory })} className={cn(field, "mt-1")}>
              {VISION_CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold text-sub">Aim by (optional)<input type="date" value={draft.targetDate} onChange={(e) => setDraft({ ...draft, targetDate: e.target.value })} className={cn(field, "mt-1")} /></label>
          <label className="text-sm font-semibold text-sub">
            Picture (optional)
            <input
              type="file"
              accept="image/*"
              className={cn(field, "mt-1")}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void fileToDataUrl(f, 700).then(({ src }) => setDraft((d) => ({ ...d, image: src })));
                e.target.value = "";
              }}
            />
          </label>
          {draft.image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={draft.image} alt="Vision" className="max-h-28 rounded-xl object-cover" />
          )}
        </div>
        <button
          className={btn}
          disabled={!draft.text.trim() || cards.length >= BOARD_MAX}
          onClick={() => {
            persist([{ ...draft, id: visionId(), createdAt: Date.now() }, ...cards]);
            setDraft(emptyCard());
          }}
        >
          <Plus className="mr-1 inline size-4" /> Pin to board
        </button>
        {storageWarn && <p className="text-sm text-amber-300">⚠️ Device storage is full — the board couldn't be saved. Export it as PNG/text to keep a copy.</p>}
        <p className="text-xs text-sub">A vision board, not a resolution tracker: no streaks, no scores, no guilt — just the picture of where you're headed. Stored on this device.</p>
      </div>
      {cards.length > 0 && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {cards.map((c) => (
              <article
                key={c.id}
                draggable
                onDragStart={() => setDragId(c.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragId && dragId !== c.id) persist(moveCardTo(cards, dragId, cards.findIndex((x) => x.id === c.id)));
                  setDragId(null);
                }}
                className={cn("overflow-hidden rounded-2xl bg-side", dragId === c.id && "opacity-50")}
              >
                <div className="flex items-center gap-2 px-3 py-2 text-sm font-bold text-[#10131c]" style={{ background: CATEGORY_COLORS[c.category] }}>
                  <span className="min-w-0 flex-1 truncate">{c.category}{c.targetDate ? ` · by ${c.targetDate}` : ""}</span>
                  <button onClick={() => persist(moveCard(cards, c.id, -1))} className="grid size-6 place-items-center rounded-full bg-black/15" aria-label="Move earlier"><ArrowUp className="size-3.5" /></button>
                  <button onClick={() => persist(moveCard(cards, c.id, 1))} className="grid size-6 place-items-center rounded-full bg-black/15" aria-label="Move later"><ArrowDown className="size-3.5" /></button>
                  <button onClick={() => persist(cards.filter((x) => x.id !== c.id))} className="grid size-6 place-items-center rounded-full bg-black/15" aria-label="Remove card"><Trash2 className="size-3.5" /></button>
                </div>
                {c.image && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.image} alt="" className="h-28 w-full object-cover" />
                )}
                <p className="p-3 font-semibold">{c.text}</p>
              </article>
            ))}
          </div>
          <div className={cn(box, "flex flex-wrap gap-2")}>
            <button className={btn} disabled={exporting} onClick={() => void exportPng()}>
              <ImageDown className="mr-1 inline size-4" /> {exporting ? "Rendering…" : "Export board as PNG"}
            </button>
            <button className={btnGhost} onClick={() => download(boardToText(cards), "2027-vision-board.txt")}>
              Export as text
            </button>
            <button className={btnGhost} onClick={() => copyText(boardToText(cards), "Vision board copied")}>
              <Copy className="mr-1 inline size-4" /> Copy
            </button>
          </div>
        </>
      )}
    </AppFrame>
  );
}

/* ───────────────── 10 · Winter Sticker Pack Maker ─────────────────── */

const FRAME_EMOJI: Record<StickerFrame, string> = { snow: "❄️", frost: "🧊", pine: "🌲", candy: "🍬" };

export function StickerPackMaker({ onBack, mobile }: P) {
  const userId = useApp((s) => s.userId);
  const myName = useApp((s) => (s.userId ? s.profiles[s.userId]?.display_name ?? "Me" : "Me"));
  const [packs, setPacks] = useState<StickerPack[]>([]);
  const [curId, setCurId] = useState("");
  const [storageWarn, setStorageWarn] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const loaded = loadPacks();
    const all = loaded.length ? loaded : [emptyPack()];
    setPacks(all);
    setCurId(all[0].id);
    if (!loaded.length) savePacks(all);
  }, []);
  const pack = packs.find((p) => p.id === curId) ?? packs[0];
  const update = (next: StickerPack) => {
    const all = packs.map((p) => (p.id === next.id ? { ...next, updatedAt: Date.now() } : p));
    setPacks(all);
    setStorageWarn(!savePacks(all));
  };
  if (!pack) return null;

  const addFiles = async (files: FileList | null) => {
    if (!files) return;
    const added: Sticker[] = [];
    for (const f of Array.from(files).slice(0, PACK_MAX_STICKERS - pack.stickers.length)) {
      try {
        const { src, w, h } = await fileToDataUrl(f, 640, "image/png");
        added.push({ id: stickerId(), src, caption: "", frame: "snow", w, h });
      } catch {
        /* skip */
      }
    }
    if (added.length) update({ ...pack, stickers: [...pack.stickers, ...added] });
  };

  const renderSticker = async (s: Sticker): Promise<Blob | null> => {
    const { w, h, pad } = stickerOutputSize(s.w, s.h, 512);
    const captionH = s.caption.trim() ? 44 : 0;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h + captionH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const frame = frameById(s.frame);
    // die-cut body: rounded rect in the frame ring colour, transparent outside
    ctx.fillStyle = frame.ring;
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h + captionH, 36);
    ctx.fill();
    const img = await loadImg(s.src);
    drawCover(ctx, img, pad, pad, w - pad * 2, h - pad * 2);
    if (s.frame === "candy") {
      ctx.strokeStyle = frame.accent;
      ctx.lineWidth = 6;
      ctx.setLineDash([18, 12]);
      ctx.beginPath();
      ctx.roundRect(6, 6, w - 12, h + captionH - 12, 30);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (s.caption.trim()) {
      ctx.fillStyle = frame.accent;
      ctx.font = "800 30px system-ui, sans-serif";
      ctx.textAlign = "center";
      const lines = wrapText(s.caption.trim(), 22).slice(0, 1);
      ctx.fillText(lines[0] ?? "", w / 2, h + 32);
    }
    return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  };

  const exportAll = async () => {
    setBusy(true);
    try {
      for (const [i, s] of pack.stickers.entries()) {
        const blob = await renderSticker(s);
        if (blob) await saveBlob(blob, stickerFileName(pack, s, i));
      }
      download(JSON.stringify(packManifest(pack), null, 2), `${pack.name || "sticker-pack"}-manifest.json`, "application/json");
      toast("Stickers + manifest downloaded", "success");
    } finally {
      setBusy(false);
    }
  };

  const shareToken = () => {
    if (!userId) {
      toast("Sign in to share a creation token", "error");
      return;
    }
    const emojis = pack.stickers.map((s) => FRAME_EMOJI[s.frame]).slice(0, 24);
    const creation = makeCreation({ kind: "stickers", name: pack.name || "My Stickers", authorId: userId, authorName: myName, rank: myRank(), data: { emojis } });
    const token = creation ? creationMessageContent(creation) : null;
    if (!token) {
      toast("Pack is too big to fit a creation token — export the PNGs instead", "error");
      return;
    }
    copyText(token, "Creation token copied — paste it in any chat");
  };

  return (
    <AppFrame title="Sticker Pack Maker" Icon={StickerIcon} iconClass="text-[#7cc4ff]" mobile={mobile} onBack={onBack} wide>
      <div className={cn(box, "flex flex-wrap items-center gap-2")}>
        <span className="text-sm font-semibold text-sub">Pack</span>
        <select value={pack.id} onChange={(e) => setCurId(e.target.value)} className={cn(smallField, "min-w-0 flex-1")}>
          {packs.map((p) => (
            <option key={p.id} value={p.id}>{p.name} · {p.stickers.length} stickers</option>
          ))}
        </select>
        <button
          className={btnGhost}
          onClick={() => {
            const p = emptyPack();
            const all = [p, ...packs];
            setPacks(all);
            savePacks(all);
            setCurId(p.id);
          }}
        >
          <Plus className="mr-1 inline size-4" /> New pack
        </button>
        <label className={cn(btn, "cursor-pointer")}>
          <Plus className="mr-1 inline size-4" /> Add photos
          <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }} />
        </label>
      </div>
      <div className={cn(box, "space-y-3")}>
        <label className="block text-sm font-semibold text-sub">
          Pack name
          <input value={pack.name} onChange={(e) => update({ ...pack, name: e.target.value })} className={cn(field, "mt-1")} />
        </label>
        {storageWarn && <p className="text-sm text-amber-300">⚠️ Device storage is full — pack changes couldn't be saved. Export your stickers now.</p>}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {pack.stickers.map((s) => {
            const frame = frameById(s.frame);
            return (
              <div key={s.id} className="space-y-2">
                <div className="rounded-[28px] p-2.5" style={{ background: frame.ring }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={s.src} alt={s.caption || "Sticker"} className="aspect-square w-full rounded-[20px] object-cover" />
                  {s.caption && <div className="pt-1.5 text-center text-sm font-extrabold" style={{ color: frame.accent }}>{s.caption}</div>}
                </div>
                <input
                  value={s.caption}
                  onChange={(e) => update({ ...pack, stickers: pack.stickers.map((x) => (x.id === s.id ? { ...x, caption: e.target.value } : x)) })}
                  placeholder="Caption"
                  className={cn(smallField, "w-full")}
                />
                <div className="flex items-center gap-1.5">
                  <select
                    value={s.frame}
                    onChange={(e) => update({ ...pack, stickers: pack.stickers.map((x) => (x.id === s.id ? { ...x, frame: e.target.value as StickerFrame } : x)) })}
                    className={cn(smallField, "min-w-0 flex-1")}
                    aria-label="Sticker frame"
                  >
                    {STICKER_FRAMES.map((f) => (
                      <option key={f.id} value={f.id}>{f.name}</option>
                    ))}
                  </select>
                  <button
                    className={btnGhost}
                    disabled={busy}
                    onClick={() => {
                      void renderSticker(s).then((blob) => {
                        if (blob) void saveBlob(blob, stickerFileName(pack, s, pack.stickers.findIndex((x) => x.id === s.id)));
                      });
                    }}
                  >
                    PNG
                  </button>
                  <button onClick={() => update({ ...pack, stickers: pack.stickers.filter((x) => x.id !== s.id) })} className="grid size-8 place-items-center rounded-full text-sub hover:bg-black/25" aria-label="Remove sticker">
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </div>
            );
          })}
          {pack.stickers.length === 0 && <p className="col-span-full py-6 text-center text-sm text-sub">No stickers yet — add photos or drawings and give them frames.</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={btn} disabled={pack.stickers.length === 0 || busy} onClick={() => void exportAll()}>
            <ImageDown className="mr-1 inline size-4" /> {busy ? "Rendering…" : "Export all stickers + manifest"}
          </button>
          <button className={btnGhost} disabled={pack.stickers.length === 0} onClick={shareToken}>
            <Copy className="mr-1 inline size-4" /> Copy Nexus creation token
          </button>
        </div>
        <p className="text-xs text-sub">
          Sticker PNGs have a die-cut border with transparent corners. The creation token shares the pack as a Nexus <em>emoji</em> sticker creation (the existing [creation:…] format) — your photo stickers themselves travel as the exported PNG files. Packs are stored on this device.
        </p>
      </div>
    </AppFrame>
  );
}
