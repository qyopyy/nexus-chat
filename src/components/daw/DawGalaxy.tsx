"use client";

// 999 Studio — the frame every screen of the studio sits in, and its
// backdrop (1.104.0): a purple spiral galaxy. The galaxy is painted once
// into a canvas (dawGalaxy.ts decides where everything goes) and stretched
// to cover the window, so it costs nothing while a song plays. Two thin
// layers of stars twinkle over it on the screens where nobody is recording.
//
// While a song is open the frame is marked data-working: the stylesheet
// then lifts the sky above the Nexus-wide decorations (snow, garlands), so
// nothing drifts behind a waveform, and stills the twinkle.

import { type ReactNode, createContext, useContext, useEffect, useRef, useState } from "react";
import { NEBULA_SHRINK, galaxyCanvasSize, galaxyStillFits, paintGalaxy, paintNebula, paintStars, planGalaxy } from "@/lib/dawGalaxy";

const WorkingContext = createContext<(on: boolean) => void>(() => undefined);

/** The studio's frame: its theme, the sky behind every screen, and whether a song is open in it. */
export function DawScope({ children }: { children: ReactNode }) {
  const [working, setWorking] = useState(false);
  return (
    <div className="daw-scope" data-daw-theme="999" data-working={working ? "" : undefined}>
      <DawGalaxy />
      <WorkingContext.Provider value={setWorking}>{children}</WorkingContext.Provider>
    </div>
  );
}

/** Call from the screen a song is worked on: marks the frame for as long as that screen is up. */
export function useStudioOpen(): void {
  const setWorking = useContext(WorkingContext);
  useEffect(() => {
    setWorking(true);
    return () => setWorking(false);
  }, [setWorking]);
}

/**
 * Paint the sky for a window of w × h CSS pixels into the canvas. The soft
 * nebula goes onto a small canvas first and is stretched over the big one,
 * then the stars are put on top at full size: to the eye the same picture,
 * in under half the time (measured in Chrome at phone, tablet and computer
 * sizes). False when the device has no canvas to paint on.
 */
function paintSky(canvas: HTMLCanvasElement, w: number, h: number): boolean {
  const size = galaxyCanvasSize(w, h, window.devicePixelRatio);
  canvas.width = size.width;
  canvas.height = size.height;
  const g = canvas.getContext("2d");
  if (!g) return false;
  const plan = planGalaxy(w, h);
  const soft = document.createElement("canvas");
  soft.width = Math.max(1, Math.ceil(size.width / NEBULA_SHRINK));
  soft.height = Math.max(1, Math.ceil(size.height / NEBULA_SHRINK));
  const sg = soft.getContext("2d");
  if (!sg) {
    paintGalaxy(g, plan, size.scale);
    return true;
  }
  paintNebula(sg, plan, soft.width / plan.w);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  g.globalCompositeOperation = "source-over";
  g.drawImage(soft, 0, 0, size.width, size.height);
  paintStars(g, plan, size.scale);
  return true;
}

function DawGalaxy() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [painted, setPainted] = useState(false);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    /** the window the sky was last painted for */
    let sky = { w: 0, h: 0 };
    let timer = 0;
    let idle = 0;
    const paint = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (w < 1 || h < 1 || galaxyStillFits(sky.w, sky.h, w, h)) return;
      try {
        if (!paintSky(canvas, w, h)) return; // no canvas: the stylesheet's own gradient stays
        sky = { w, h };
        setPainted(true);
      } catch {
        /* a canvas the device refuses (out of memory): the gradient stays */
      }
    };
    // The first sky waits for a quiet moment: the page is already deep violet (the stylesheet's gradient),
    // and opening the studio matters more than its backdrop. Not every browser can say when it is idle.
    const ric = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
    if (ric) idle = ric(paint, { timeout: 700 });
    else timer = window.setTimeout(paint, 60);
    // A phone's address bar sliding away is not a new sky; turning the phone or enlarging the window is.
    const onResize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(paint, 180);
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.clearTimeout(timer);
      if (idle) (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(idle);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return (
    <div className="dw-sky" aria-hidden="true">
      <canvas ref={ref} className={`dw-sky-canvas${painted ? " is-on" : ""}`} />
      <span className="dw-sky-stars" />
      <span className="dw-sky-stars is-far" />
    </div>
  );
}
