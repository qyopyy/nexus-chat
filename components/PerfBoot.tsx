"use client";

import { useEffect } from "react";
import { avgFrameMs, resolveLite, struggling, type DeviceHints } from "@/lib/perf";
import { getPerfMode, measuredLite, onPerfChange, rememberLite } from "@/lib/perfClient";

function hints(): DeviceHints {
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  return {
    memoryGb: n.deviceMemory,
    cores: n.hardwareConcurrency,
    saveData: !!n.connection?.saveData,
    reducedMotion: !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
  };
}

/**
 * Keeps Nexus light on weak laptops and phones:
 *  - "Lite" turns off blur glass, decorative looping animations and the video wallpaper (see globals.css, html[data-perf=lite]).
 *  - Auto mode switches to Lite by itself when the device is small or the page is measurably choppy.
 *  - Animations and the video pause while the tab is in the background.
 */
export default function PerfBoot() {
  useEffect(() => {
    const root = document.documentElement;
    let lite = false;

    const apply = () => {
      lite = resolveLite(getPerfMode(), hints(), measuredLite());
      root.dataset.perf = lite ? "lite" : "full";
      syncVideo();
    };
    const syncVideo = () => {
      const v = document.getElementById("nexus-bg-video") as HTMLVideoElement | null;
      if (!v) return;
      if (lite || document.hidden) v.pause();
      else void v.play().catch(() => {});
    };
    const onVis = () => {
      if (document.hidden) root.setAttribute("data-hidden", "");
      else root.removeAttribute("data-hidden");
      syncVideo();
    };

    apply();
    onVis();
    document.addEventListener("visibilitychange", onVis);
    const off = onPerfChange(apply);
    // a wallpaper video that is added later (theme applies after mount) gets the same treatment
    const mo = new MutationObserver(syncVideo);
    mo.observe(document.body, { childList: true });

    // measure how smoothly the page really draws, a few seconds after it settles (auto mode only, until Lite is on)
    let raf = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stamps: number[] = [];
    let rounds = 0;
    const sample = (t: number) => {
      if (document.hidden) {
        stamps = [];
      } else {
        stamps.push(t);
      }
      // enough evidence: 90 frames, or 2.5 s on a slow page (at least 16 frames)
      if (stamps.length < 90 && !(stamps.length >= 16 && t - stamps[0] >= 2500)) {
        raf = requestAnimationFrame(sample);
        return;
      }
      const ms = avgFrameMs(stamps);
      stamps = [];
      rounds++;
      if (ms && struggling(ms) && getPerfMode() === "auto") {
        rememberLite();
        return;
      }
      if (rounds < 2) timer = setTimeout(() => (raf = requestAnimationFrame(sample)), 6000);
    };
    if (getPerfMode() === "auto" && !lite) timer = setTimeout(() => (raf = requestAnimationFrame(sample)), 3500);

    return () => {
      document.removeEventListener("visibilitychange", onVis);
      off();
      mo.disconnect();
      if (raf) cancelAnimationFrame(raf);
      if (timer) clearTimeout(timer);
    };
  }, []);

  return null;
}
