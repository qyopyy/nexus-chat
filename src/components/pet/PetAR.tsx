"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { petSvg, type AccId, type Mood } from "@/lib/pet/petArt";
import { PetStage } from "./PetStage";
import { useT } from "@/lib/i18n/store";
import type { PetLook } from "@/lib/pet/petLook";

type Pose = { x: number; y: number; s: number };

/** The pet standing in your room: live camera behind, the pet in front that you can drag and pinch. Photos are composed on a canvas. */
export function PetAR({ look, mood, accs, name, onPhoto, onPet, onClose }: { look: PetLook; mood: Mood; accs: AccId[]; name: string; onPhoto: () => void; onPet: () => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const t = useT();
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [cam, setCam] = useState<"loading" | "ok" | "off">("loading");
  const [pose, setPose] = useState<Pose>({ x: 0.5, y: 0.68, s: 1 });
  const [flash, setFlash] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ d: number; s: number } | null>(null);
  const SIZE = 0.62; // pet width as a share of the frame at scale 1

  const stop = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };
  useEffect(() => {
    let dead = false;
    setCam("loading");
    stop();
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera api");
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false });
        if (dead) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        if (video.current) {
          video.current.srcObject = s;
          await video.current.play().catch(() => {});
        }
        setCam("ok");
      } catch {
        if (!dead) setCam("off");
      }
    })();
    return () => {
      dead = true;
      stop();
    };
  }, [facing]);

  const onDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current = { d: Math.hypot(a.x - b.x, a.y - b.y), s: pose.s };
    }
  };
  const onMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && gesture.current) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const s = Math.max(0.35, Math.min(2.6, gesture.current.s * (d / Math.max(10, gesture.current.d))));
      setPose((p) => ({ ...p, s }));
    } else if (pointers.current.size === 1) {
      setPose((p) => ({ ...p, x: Math.max(0.05, Math.min(0.95, p.x + (e.clientX - prev.x) / r.width)), y: Math.max(0.1, Math.min(0.98, p.y + (e.clientY - prev.y) / r.height)) }));
    }
  };
  const onUp = (e: React.PointerEvent) => {
    const moved = pointers.current.get(e.pointerId);
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) gesture.current = null;
    void moved;
  };

  const snap = useCallback(async () => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(r.width * dpr);
    const H = Math.round(r.height * dpr);
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d")!;
    const v = video.current;
    if (cam === "ok" && v && v.videoWidth) {
      const k = Math.max(W / v.videoWidth, H / v.videoHeight);
      const dw = v.videoWidth * k;
      const dh = v.videoHeight * k;
      g.save();
      if (facing === "user") {
        g.translate(W, 0);
        g.scale(-1, 1);
      }
      g.drawImage(v, (W - dw) / 2, (H - dh) / 2, dw, dh);
      g.restore();
    } else {
      const grad = g.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, "#3b2f6b");
      grad.addColorStop(1, "#14172e");
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);
    }
    const pw = W * SIZE * pose.s;
    const svg = petSvg(look, mood, accs).replace("<svg ", `<svg width="240" height="240" `);
    const img = new Image();
    await new Promise<void>((res) => {
      img.onload = () => res();
      img.onerror = () => res();
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    });
    g.drawImage(img, pose.x * W - pw / 2, pose.y * H - pw * 0.9, pw, pw);
    g.font = `800 ${Math.round(W * 0.035)}px system-ui,sans-serif`;
    g.fillStyle = "rgba(255,255,255,.85)";
    g.textAlign = "right";
    g.fillText(`${name} · Nexus Pet`, W - 14 * dpr, H - 14 * dpr);
    setFlash(true);
    setTimeout(() => setFlash(false), 150);
    const blob: Blob | null = await new Promise((res) => c.toBlob((b) => res(b), "image/jpeg", 0.9));
    onPhoto();
    if (!blob) return;
    const file = new File([blob], `${name || "pet"}-nexus-pet.jpg`, { type: "image/jpeg" });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: `${name} on Nexus Pet` });
        return;
      }
    } catch {
      /* cancelled share falls through to nothing: the photo still counted */
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    setNote(t("Photo saved to your downloads"));
    setTimeout(() => setNote(null), 2500);
  }, [accs, cam, facing, look, mood, name, onPhoto, pose, t]);

  return (
    <div className="nxp fixed inset-0 z-[80] flex flex-col bg-black text-white">
      <div ref={box} className="relative flex-1 touch-none overflow-hidden" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <video ref={video} playsInline muted autoPlay className="absolute inset-0 size-full object-cover" style={{ transform: facing === "user" ? "scaleX(-1)" : undefined, display: cam === "ok" ? "block" : "none" }} />
        {cam !== "ok" && <div className="absolute inset-0 bg-gradient-to-b from-[#3b2f6b] to-[#14172e]" />}
        {cam === "off" && <div className="absolute inset-x-6 top-24 rounded-2xl bg-black/60 p-3 text-center text-sm">{t("Camera not available, so {name} is on a plain backdrop. Allow camera access in your browser or phone settings to see the room.", { name })}</div>}
        <div className="absolute" style={{ left: `${pose.x * 100}%`, top: `${pose.y * 100}%`, width: `${SIZE * pose.s * 100}%`, aspectRatio: "1", transform: "translate(-50%,-90%)" }}>
          <PetStage look={look} mood={mood} accs={accs} onPoke={onPet} />
        </div>
        {flash && <div className="absolute inset-0 bg-white/80" />}
        {note && <div className="absolute inset-x-0 bottom-28 mx-auto w-fit rounded-full bg-black/70 px-4 py-2 text-sm">{note}</div>}
        <div className="pointer-events-none absolute inset-x-0 top-[max(64px,calc(env(safe-area-inset-top)+52px))] text-center text-xs text-white/80 drop-shadow">{t("Drag to move · pinch to resize · tap to pet")}</div>
      </div>
      <div className="absolute inset-x-0 top-0 flex items-center justify-between px-4 pt-[max(12px,env(safe-area-inset-top))]">
        <button onClick={onClose} className="rounded-full bg-black/50 px-3 py-1.5 text-sm font-bold backdrop-blur">{t("✕ Close")}</button>
        <button onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))} className="rounded-full bg-black/50 px-3 py-1.5 text-sm font-bold backdrop-blur">{t("🔄 Flip")}</button>
      </div>
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-6 bg-gradient-to-t from-black/70 to-transparent pb-[max(20px,env(safe-area-inset-bottom))] pt-10">
        <button onClick={() => setPose((p) => ({ ...p, s: Math.max(0.35, p.s - 0.15) }))} className="grid size-11 place-items-center rounded-full bg-white/15 text-xl font-bold backdrop-blur" aria-label={t("Smaller")}>−</button>
        <button onClick={snap} className="grid size-[72px] place-items-center rounded-full border-4 border-white bg-white/20 active:scale-95" aria-label={t("Take photo")}>
          <span className="size-14 rounded-full bg-white" />
        </button>
        <button onClick={() => setPose((p) => ({ ...p, s: Math.min(2.6, p.s + 0.15) }))} className="grid size-11 place-items-center rounded-full bg-white/15 text-xl font-bold backdrop-blur" aria-label={t("Bigger")}>+</button>
      </div>
    </div>
  );
}
