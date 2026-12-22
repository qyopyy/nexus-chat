"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download, HardDrive, Maximize, Minus, Plus, X } from "lucide-react";
import { downloadAttachment } from "@/lib/downloadAttachment";
import { saveResultMessage } from "@/lib/saveFile";
import { haptic } from "@/lib/haptics";
import { toast } from "@/store/app";
import { usePrefs } from "@/lib/prefs";
import { clampZoom, IDENTITY_ZOOM, isZoomed, panBy, pinchZoom, toggleZoom, wheelZoom, zoomAt, type ZoomState } from "@/lib/photoZoom";
import { cn } from "@/lib/utils";
import SaveToDriveSheet from "./SaveToDriveSheet";

type Props = {
  open: boolean;
  url: string;
  name?: string | null;
  onClose: () => void;
};

type Gesture = {
  mode: "pan" | "pinch" | "swipe" | null;
  startZoom: ZoomState;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  startDist: number;
  moved: boolean;
  downAt: number;
};

/**
 * Full-screen photo viewer: transform-based zoom (pinch, double-tap/click
 * 1×↔2.5×, wheel, +/− buttons, reset), pan while zoomed, swipe-down or
 * backdrop tap to close — close gestures only apply at 1× so they never
 * fight the zoom. Also the home of "Save to Drive" for photos.
 */
export default function AttachViewer({ open, url, name, onClose }: Props) {
  const [busy, setBusy] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [zoom, setZoom] = useState<ZoomState>(IDENTITY_ZOOM);
  const [gesturing, setGesturing] = useState(false);
  const reduceMotion = usePrefs((s) => s.reduceMotion);
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<Gesture>({ mode: null, startZoom: IDENTITY_ZOOM, startX: 0, startY: 0, lastX: 0, lastY: 0, startDist: 0, moved: false, downAt: 0 });
  const lastTap = useRef<{ at: number; x: number; y: number }>({ at: 0, x: 0, y: 0 });
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  useEffect(() => {
    if (!open) return;
    setZoom(IDENTITY_ZOOM);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, url, onClose]);

  // wheel zoom needs a non-passive listener to stop the page zooming/scrolling
  useEffect(() => {
    if (!open) return;
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = stage.getBoundingClientRect();
      const focal = { x: e.clientX - rect.left - rect.width / 2, y: e.clientY - rect.top - rect.height / 2 };
      setZoom((z) => wheelZoom(z, focal, e.deltaY, sizes().view, sizes().content));
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open ]);

  if (!open || typeof document === "undefined") return null;

  const filename = name?.trim() || "image.jpg";
  const zoomed = isZoomed(zoom);

  function sizes() {
    const stage = stageRef.current;
    const img = imgRef.current;
    return {
      view: { w: stage?.clientWidth ?? 0, h: stage?.clientHeight ?? 0 },
      content: { w: img?.clientWidth ?? 0, h: img?.clientHeight ?? 0 },
    };
  }

  function focalOf(clientX: number, clientY: number) {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: clientX - rect.left - rect.width / 2, y: clientY - rect.top - rect.height / 2 };
  }

  async function save() {
    if (busy) return;
    setBusy(true);
    haptic.light();
    const ok = await downloadAttachment(url, filename);
    setBusy(false);
    toast(saveResultMessage(ok), ok === "saved" ? "success" : "info");
  }

  const stepZoom = (dir: 1 | -1) => {
    const { view, content } = sizes();
    setZoom((z) => zoomAt(z, { x: 0, y: 0 }, z.scale * (dir === 1 ? 1.5 : 1 / 1.5), view, content));
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    g.lastX = e.clientX;
    g.lastY = e.clientY;
    if (pointers.current.size === 1) {
      g.startX = e.clientX;
      g.startY = e.clientY;
      g.startZoom = zoomRef.current;
      g.moved = false;
      g.downAt = Date.now();
      g.mode = zoomRef.current.scale > 1 ? "pan" : "swipe";
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      g.mode = "pinch";
      g.startZoom = zoomRef.current;
      g.startDist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      g.moved = true;
    }
    setGesturing(true);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const { view, content } = sizes();
    if (g.mode === "pinch" && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      const mid = focalOf((a!.x + b!.x) / 2, (a!.y + b!.y) / 2);
      setZoom(pinchZoom(g.startZoom, g.startZoom.scale, g.startDist, dist, mid, view, content));
      return;
    }
    if (g.mode === "pan") {
      const dx = e.clientX - g.lastX;
      const dy = e.clientY - g.lastY;
      if (Math.abs(e.clientX - g.startX) + Math.abs(e.clientY - g.startY) > 4) g.moved = true;
      setZoom((z) => panBy(z, dx, dy, view, content));
    } else if (g.mode === "swipe") {
      if (Math.abs(e.clientX - g.startX) + Math.abs(e.clientY - g.startY) > 8) g.moved = true;
    }
    g.lastX = e.clientX;
    g.lastY = e.clientY;
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const wasPinch = gesture.current.mode === "pinch";
    pointers.current.delete(e.pointerId);
    if (pointers.current.size > 0) return;
    setGesturing(false);
    const g = gesture.current;
    const mode = g.mode;
    g.mode = null;
    if (wasPinch) return;
    // swipe down at 1x closes — only ever at 1x, so it can't fight a pan
    if (mode === "swipe") {
      const dy = e.clientY - g.startY;
      const dx = e.clientX - g.startX;
      if (dy > 90 && Math.abs(dy) > Math.abs(dx) * 1.4) {
        onClose();
        return;
      }
    }
    // taps: a quick double-tap toggles zoom; single taps do nothing here.
    // Touch/pen only — the mouse path is onDoubleClick (both would fire and cancel out).
    const quick = Date.now() - g.downAt < 400;
    if (!g.moved && quick && mode !== null && e.pointerType !== "mouse") {
      const now = Date.now();
      const nearLast = Math.hypot(e.clientX - lastTap.current.x, e.clientY - lastTap.current.y) < 48;
      if (now - lastTap.current.at < 320 && nearLast) {
        lastTap.current = { at: 0, x: 0, y: 0 };
        const { view, content } = sizes();
        setZoom((z) => toggleZoom(z, focalOf(e.clientX, e.clientY), view, content));
      } else {
        lastTap.current = { at: now, x: e.clientX, y: e.clientY };
      }
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[96] flex flex-col bg-black/92 pt-safe backdrop-blur-sm" role="dialog" aria-modal aria-label={filename}>
      <header className="flex shrink-0 items-center gap-1.5 px-2 py-2 min-[400px]:gap-2 min-[400px]:px-3 min-[400px]:py-3" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={onClose} className="grid size-10 place-items-center rounded-full text-white/85 hover:bg-white/10" aria-label="Close">
          <X className="size-5" />
        </button>
        <div className="min-w-0 flex-1 truncate text-sm font-semibold text-white/90">{filename}</div>
        <div className="flex items-center gap-0.5 rounded-full bg-white/10 px-1 py-0.5">
          <button type="button" onClick={() => stepZoom(-1)} disabled={zoom.scale <= 1} className="grid size-8 place-items-center rounded-full text-white hover:bg-white/15 disabled:opacity-35" aria-label="Zoom out">
            <Minus className="size-4" />
          </button>
          <span className="w-11 text-center text-xs font-semibold text-white/85 tabular-nums">{Math.round(zoom.scale * 100)}%</span>
          <button type="button" onClick={() => stepZoom(1)} disabled={zoom.scale >= 4} className="grid size-8 place-items-center rounded-full text-white hover:bg-white/15 disabled:opacity-35" aria-label="Zoom in">
            <Plus className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(IDENTITY_ZOOM)}
            disabled={!zoomed}
            className="grid size-8 place-items-center rounded-full text-white hover:bg-white/15 disabled:opacity-35"
            aria-label="Reset zoom"
          >
            <Maximize className="size-4" />
          </button>
        </div>
        <button
          type="button"
          onClick={() => setSaveOpen(true)}
          className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/15 px-3.5 text-sm font-semibold text-white hover:bg-white/25"
          aria-label="Save to Nexus Drive"
        >
          <HardDrive className="size-4" />
          <span className="max-[480px]:hidden">Save to Drive</span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void save()}
          className={cn("inline-flex h-10 items-center gap-1.5 rounded-full bg-white/15 px-3.5 text-sm font-semibold text-white hover:bg-white/25 disabled:opacity-50")}
          aria-label="Download"
        >
          <Download className="size-4" />
          {busy ? "…" : "Download"}
        </button>
      </header>

      <div
        ref={stageRef}
        className={cn("relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-2 pb-safe-3 min-[400px]:p-4", zoomed ? "cursor-grab active:cursor-grabbing" : "cursor-default")}
        style={{ touchAction: "none" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClick={(e) => {
          // backdrop tap closes — at 1x only; a zoomed view never closes by accident
          if (e.target === e.currentTarget && !zoomed && !gesture.current.moved) onClose();
        }}
        onDoubleClick={(e) => {
          const { view, content } = sizes();
          setZoom((z) => toggleZoom(z, focalOf(e.clientX, e.clientY), view, content));
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={imgRef}
          src={url}
          alt={filename}
          draggable={false}
          className="max-h-full max-w-full object-contain select-none"
          style={{
            transform: `translate3d(${zoom.tx}px, ${zoom.ty}px, 0) scale(${zoom.scale})`,
            transition: gesturing || reduceMotion ? "none" : "transform 180ms ease-out",
          }}
          onClick={(e) => e.stopPropagation()}
          onLoad={() => setZoom((z) => clampZoom(z, sizes().view, sizes().content))}
        />
      </div>

      <SaveToDriveSheet open={saveOpen} onClose={() => setSaveOpen(false)} source={{ url, name: filename }} aboveViewer />
    </div>,
    document.body,
  );
}

/** Compact download control for non-image attachments in the bubble. */
export function AttachDownloadButton({
  url,
  name,
  className,
  label = "Download",
}: {
  url: string;
  name?: string | null;
  className?: string;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      title={label}
      aria-label={label}
      className={className}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        if (busy) return;
        if (usePrefs.getState().confirmDownloads && !window.confirm(`Save ${name?.trim() || "this file"} to this device?`)) return;
        setBusy(true);
        haptic.light();
        void downloadAttachment(url, name?.trim() || "download").then((ok) => {
          setBusy(false);
          toast(saveResultMessage(ok), ok === "saved" ? "success" : "info");
        });
      }}
    >
      <Download className="size-4" />
      {busy ? "…" : null}
    </button>
  );
}
