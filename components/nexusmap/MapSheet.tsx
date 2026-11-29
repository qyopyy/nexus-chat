"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type Snap = 0 | 1 | 2;

/** Heights (px) of the three stops for a map that is `host` px tall. */
export function sheetStops(host: number): [number, number, number] {
  const H = Math.max(360, host);
  return [Math.min(150, Math.round(H * 0.2)), Math.round(H * 0.48), Math.round(H * 0.92)];
}

/** Apple-Maps-style bottom sheet with three heights (peek, half, full). Drag the header to move it. */
export default function MapSheet({
  snap,
  onSnap,
  hostHeight,
  hidden,
  header,
  children,
}: {
  snap: Snap;
  onSnap: (s: Snap) => void;
  hostHeight: number;
  hidden?: boolean;
  header: React.ReactNode;
  children: React.ReactNode;
}) {
  const stops = sheetStops(hostHeight);
  const full = stops[2];
  const [drag, setDrag] = useState<number | null>(null); // current sheet height while dragging
  const st = useRef<{ y: number; h: number; t: number; v: number } | null>(null);

  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("input,button,a,textarea,select")) return;
    st.current = { y: e.clientY, h: stops[snap], t: performance.now(), v: 0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag(stops[snap]);
  };
  const onMove = (e: React.PointerEvent) => {
    const s = st.current;
    if (!s) return;
    const now = performance.now();
    const h = Math.max(stops[0] - 20, Math.min(full, s.h + (s.y - e.clientY)));
    s.v = (h - (drag ?? s.h)) / Math.max(1, now - s.t);
    s.t = now;
    setDrag(h);
  };
  const onUp = () => {
    const s = st.current;
    st.current = null;
    if (s === null || drag === null) return;
    const projected = drag + s.v * 180;
    let best: Snap = 0;
    for (const i of [0, 1, 2] as const) if (Math.abs(stops[i] - projected) < Math.abs(stops[best] - projected)) best = i;
    setDrag(null);
    onSnap(best);
  };

  const height = drag ?? stops[snap];
  // keep the content scrollable only when the sheet is open enough to read
  const scrolls = snap >= 1 && drag === null;
  useEffect(() => {
    st.current = null;
  }, [snap]);

  return (
    <div
      className={cn("absolute inset-x-0 bottom-0 z-[600] flex flex-col rounded-t-[28px] bg-[var(--m-sheet)] text-[var(--m-txt)] shadow-[0_-8px_40px_rgba(0,0,0,.45)] ring-1 ring-white/10 backdrop-blur-2xl", drag === null && "transition-[transform] duration-300 ease-out")}
      style={{ height: full, transform: hidden ? "translateY(105%)" : `translateY(${full - height}px)`, willChange: "transform" }}
      aria-hidden={hidden}
    >
      <div onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} className="shrink-0 touch-none select-none">
        <div className="grid h-6 place-items-center">
          <span className="h-1.5 w-10 rounded-full bg-[var(--m-faint)]/60" />
        </div>
        <div className="px-4 pb-2">{header}</div>
      </div>
      <div className={cn("min-h-0 flex-1 overscroll-contain px-4", scrolls ? "overflow-y-auto" : "overflow-hidden")} style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 24px)" }}>
        {children}
      </div>
    </div>
  );
}
