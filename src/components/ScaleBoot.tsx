"use client";

import { useEffect, useRef } from "react";
import { useLiveMap } from "@/lib/liveConfig";
import { liveGet } from "@/lib/liveConfigCore";
import { uiMultiplier } from "@/lib/uiFit";
import { useAppearance } from "@/store/appearance";
import { FIT_KEY } from "./FitBoot";

/**
 * Keeps the interface fitted to the screen in real time: rotation, split view, window resize, a different phone,
 * and the owner's Live Control "Phone interface size" all update the root size at once. No update to install.
 */
export default function ScaleBoot() {
  const live = useLiveMap();
  const pct = liveGet<number>(live, "ui.phone_scale");
  const auto = liveGet<boolean>(live, "ui.auto_fit");
  const base = useAppearance((s) => s.uiScale) || 16;
  const cur = useRef({ pct, auto, base });
  const queueRef = useRef<() => void>(() => {});
  cur.current = { pct, auto, base };

  useEffect(() => {
    let raf = 0;
    const apply = () => {
      raf = 0;
      const vv = window.visualViewport;
      const mq = window.matchMedia?.("(pointer:coarse)");
      const w = Math.round(vv?.width ?? window.innerWidth);
      const h = Math.round(Math.max(vv?.height ?? 0, window.innerHeight));
      const m = uiMultiplier({ w, h, touch: !!mq?.matches }, cur.current.auto, cur.current.pct);
      (window as unknown as { __nxMul?: number }).__nxMul = m;
      document.documentElement.style.fontSize = Math.round(cur.current.base * m * 100) / 100 + "px";
      document.documentElement.style.setProperty("--ui-fit", String(m));
    };
    const queue = () => {
      if (!raf) raf = requestAnimationFrame(apply);
    };
    window.addEventListener("resize", queue);
    window.addEventListener("orientationchange", queue);
    window.visualViewport?.addEventListener("resize", queue);
    queue();
    queueRef.current = queue;
    return () => {
      window.removeEventListener("resize", queue);
      window.removeEventListener("orientationchange", queue);
      window.visualViewport?.removeEventListener("resize", queue);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  // owner's live values or your own zoom changed → apply now, and remember for the next launch's pre-paint script
  useEffect(() => {
    queueRef.current();
    try {
      localStorage.setItem(FIT_KEY, JSON.stringify({ pct, auto }));
    } catch {}
  }, [pct, auto, base]);

  return null;
}
